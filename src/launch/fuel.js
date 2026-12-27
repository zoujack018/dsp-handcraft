// 燃料发电阵列（消耗页）：火力发电厂、微型聚变发电站、人造恒星，按要多少 MW 铺正好的台数。不走排产线的搜索。
//
// 分拣器接口照用户的蓝图量（游戏贴蓝图时按分拣器两头对着哪个口、朝向对不对来认口，BuildTool_BlueprintPaste；game-rules 第 27、55 条）：
//   火力发电厂、微型聚变发电站（模型 54、118，建造盒一样 3.26 × 6.61 格）：朝向 0 时西面 0~2 号口（离中心 1.685 格，横向 +0.8 / 0 / −0.8），
//     东面 3 号口（+0.692，横向 0）、4 号口（+0.692，+0.8）；横向那 0.8 是米折成赤道的格，朝东、朝西时在东西向，图上要除以格宽。
//   人造恒星（模型 56）：2 号口在朝向 0 时的南面、离中心 1.789 格（「人造恒星10x2」）。
// 分拣器一律南北向（南北向的格子不随纬度变）。物流站在西南角，一条燃料带从站东面中间的口（10 号）出来，东西向蛇形走完（同弹射器阵列 ejector.js）。
//   火电：都挂在带南、朝东（一条带只喂一边），
//     一列 3 台首尾相接（接法同下面聚变的链），台数凑成 3 的倍数，列和列隔一个东西间距。一条带运得过来就一条带蛇形走完；
//     运不过来时几条带一行挨一行从西边进来：最南那条喂最西边几列，
//     走到头就断；下一条在它北边一行，喂往东的几列，那几列跟着往北挪一格，依次往右上错开。每条带喂满才换下一条。
//     带子从物流站的几个口出来（lanes.js，一座最多 9 条），没接站时每条带头一个图标。一层太长就分几层，每层照样错开。
//     喷增产剂时只排一条带（一台喷涂机骑一条带），不够分几份粘贴。
//   聚变（用户 2026/12/05：「可以首尾相接，后一个直接从前一个肚子里取货，能接多长看分拣器多快」，摆法照用户的火电组 test/fixtures/ref-thermal-bank.bp.txt）：
//     一条链南北一列、相邻两台隔 4 格；链头离带 3 格，带上两个分拣器送进链头的 1、0 号口，往后每一节两个分拣器从上一台的 3、4 号口取、
//     送进下一台的 1、0 号口（都长 1）。带南的链朝东（yaw 90）往南接，带北的链朝西（yaw 270）往北接，南北两边错开半个东西间距。
//     一条链最多几台：两个分拣器（按长 1 的速度）运得过来的那么多（plan/sorters.js 的 SORTER_SPEED ÷ 每台每分钟烧的燃料）。
//     带和带之间要放下两边的链：2 × (3 + 4 × (台数 − 1) + 1.15) 格。
//   人造恒星：北排朝北（yaw 0）中心在带北 4 格、分拣器长 2，南排朝南（yaw 180）中心在带南 3 格、长 1（两排中心隔 7，十字隔开 0.16 格），
//     南排往东错开 2 格（北排分拣器离北排恒星 4 格 = 5.03 m，够不着它 5 m 的覆盖，要靠南排那座）；十字离地 2.5 m 起，带子、分拣器从底下过；
//     带和带隔 14 格。纬度带太矮（极地 15 行）放不下两排时只排带北一排（中心在带北 3 格、长 1，同原图），带和带隔 7 格。
//   形状：长边不超过 64 格（metrics/shape.js 的 LANKY_FREE_LONG，同产线：小图不管长宽比）就只排一条（一层），再大挑外接 16:9 框最小的。
//   东西间距按「建设纬度」那一片最窄的格：建造盒东西宽（火电 6.60、恒星 6.84 格）÷ 格宽再加 0.1，取整往上。
// 发电建筑自己就是电线杆（游戏数据：火电、聚变连接 11.75 m、覆盖 4.5 m，人造恒星 15 m、5 m；覆盖按贴地的水平距离，PowerSystem）：
//   彼此连成一张网，也给分拣器供电（分拣器的插头在取料那头，game-rules 第 33 条）；站和喷涂机另放一座电力感应塔（站北 5 格）
//   或卫星配电站（站北 6 格），照左栏的供电，接进发电建筑那张网。
// 发电（游戏代码 PowerGeneratorComponent）：火电 2.16 MW（烧掉 2.7 MW 的燃料）、聚变 15 MW、人造恒星 72 MW（奇异湮灭燃料棒翻倍 144 MW）。
//   喷增产剂：能增产的燃料（煤、精炼油、氢、液氢燃料棒、氘核燃料棒……）每台多发 12.5% / 20% / 25%，烧燃料的速度不变；
//   反物质、奇异湮灭燃料棒只能加速：功率和烧燃料都 ×1.25 / 1.5 / 2。喷涂机骑在站口后面那段带上，增产剂带照弹射器阵列。
import { toStr, fromStr } from '../vendor/codec/parser.js';
import { GAME_VERSION, CELL_M, latZone } from '../gamedata.js';
import { powerReach } from '../rules/power.js';
import { SORTER_SPEED } from '../rules/sorter.js';
import { feedSorter, beltNotes, SUB, TESLA, COATER, PRO_SLOT, PRO_PATH, BELTS, SORTER_MODEL, PRO, SPRAYS, SPRAY, optionsOf, fits, singleExtent, records, zoneOpt, zoneNote, gridBlock, widestFor, COATER_X } from './common.js';
import { checkChains, checkCapacity, checkCoaters, powerDistance, BOXES, boxesOf, beltZ, BELT_R, NODE_GAP, isBelt, isStation, SORTER_HW, SORTER_TRIM } from './check.js';
import { STATION_PORT_AT } from '../rules/station.js';
import { LANKY_FREE_LONG, isLanky } from '../metrics/shape.js';
import { MAX_LANES, stationLanes, lanePath } from './lanes.js';
import { FUELS, GENS } from './specs.js';

/** 增产剂让能增产的燃料多发多少（incTableMilli，Mk.I~III） */
export const EXTRA = [0, 0.125, 0.2, 0.25];

export { FUELS, GENS }; // 两张表在 specs.js（网页后台一开就要）

/** 各口在朝向 0 时离中心的位置 [东, 北]（格；东西那一维是米折成赤道的格） */
const SLOT_POSE = {
  chain: { 0: [-1.685, 0.8], 1: [-1.685, 0], 2: [-1.685, -0.8], 3: [0.692, 0], 4: [0.692, 0.8] },
  star: { 2: [0, -1.789] },
};
/** 朝向 yaw 的建筑，自己坐标里的 (px, py) 转到图上（顺时针，同 check.js 的 boxesOf） */
const turn = (px, py, yaw) => {
  const t = ((Math.round(yaw) % 360) + 360) % 360;
  return t === 90 ? [py, -px] : t === 180 ? [-px, -py] : t === 270 ? [-py, px] : [px, py];
};
/** 建筑 u（{x, y, yaw}）的口 slot 在图上的位置（东西按格宽 ew 放大） */
const slotAt = (geo, u, slot, ew) => {
  const [tx, ty] = turn(...SLOT_POSE[geo][slot], u.yaw);
  return [u.x + tx / ew, u.y + ty];
};
/** 建造盒在图上占的范围（东西按格宽放大）：[x0, x1, y0, y1] */
function bodyRect(id, u, ew) {
  let r = [Infinity, -Infinity, Infinity, -Infinity];
  for (const p of boxesOf({ itemId: id, yaw: [u.yaw] })) {
    r = [Math.min(r[0], u.x + (p.x - p.hx) / ew), Math.max(r[1], u.x + (p.x + p.hx) / ew), Math.min(r[2], u.y + p.y - p.hy), Math.max(r[3], u.y + p.y + p.hy)];
  }
  return r;
}

/** 链（火电、聚变）：链头离带几格、相邻两台隔几格、一台的建造盒从中心往链尾伸多远 */
const CHAIN = { head: 3, step: 4, tail: 1.154 };
/** 火电一列几台；喂它的分拣器哪一级都运得动（最慢的两个分拣器一共 180/分，3 台烧煤正好 180） */
const COLUMN = 3;
/** 火电一列 L 台时，带子和南边（上一层）的带子至少隔几行 */
const columnRow = (L) => Math.ceil(CHAIN.head + CHAIN.step * (L - 1) + CHAIN.tail + 0.183);
/** 人造恒星每一侧：中心离带 dy、朝向、分拣器长度 */
const STAR = {
  up: { dy: 4, yaw: 0, len: 2 },
  down: { dy: -3, yaw: 180, len: 1 },
  upOnly: { dy: 3, yaw: 0, len: 1 },
  row: 14,
  rowUp: 7,
  stagger: 2,
};

const PORT = { slot: 10, dx: STATION_PORT_AT[10][0] }; // 站东面中间的口：口上那节带子在站中心东边 2 格
const NODE_AT = { tesla: { x: 2, y: 5 }, substation: { x: 0, y: 6 } }; // 配电站顶盘 5.49 格见方、离地 6 m，离站身北沿 0.07 格

/** 命令行的默认：火力发电厂烧煤、极速带、极速分拣器、星际站出货叠 4 层、电力感应塔、不喷、赤道（网页照左栏和顶上的选项传） */
const DEFAULTS = { gen: 2204, fuel: null, spray: 0, belt: 3, sorter: 2013, station: 'ils', pile: 4, power: 'tesla', warper: false, zone: 'equator', maxWidth: null, maxHeight: null, maxAspect: null };

/** 一台每分钟、满负荷：发多少 MW、烧几个燃料 */
export function perUnit(genId, fuelId, spray = 0) {
  const G = GENS[genId];
  const F = FUELS[fuelId];
  const boost = F.double ? 2 : 1;
  const mw = G.mw * boost * (F.productive ? 1 + EXTRA[spray] : SPRAY[spray].speed);
  const fuelPerMin = ((G.burn * boost * (F.productive ? 1 : SPRAY[spray].speed)) * 60) / F.mj;
  return { mw, fuelPerMin };
}

/** 链头 u 从带子（y 那一行）取料、后面的从上一台（units 里第 prev 个）取料：每台两个分拣器，进 1、0 号口 */
function linkChain(u, prev, units, y, ew) {
  for (const [fromSlot, slot] of [[3, 1], [4, 0]]) {
    const drop = slotAt('chain', u, slot, ew);
    const pick = prev === 'belt' ? [drop[0], y] : slotAt('chain', units[prev], fromSlot, ew);
    u.feeds.push({ from: prev, fromSlot: prev === 'belt' ? -1 : fromSlot, slot, pick, drop, len: 1 });
  }
}

/**
 * 一张图的排法：rows 条带，每条带每一侧 m 列（链）或 m 个位（人造恒星），共 n 台；L 一条链最多几台（人造恒星为 1）；
 * mode 'both' | 'up'（人造恒星只排带北）| 'down'（火电只排带南）。
 * 返回 { rows, row 带和带隔几格, xL, xR 带子东西两头, units: [{ x, y, yaw, r, feeds: [{ from: 'belt' | 上一台的下标, fromSlot, slot, pick, drop, len }] }] }，
 * units 按顺着带子的先后排（链里从链头往下）
 */
function layout(n, L, rows, m, o, mode) {
  const ew = o.zone.ew;
  const geo = GENS[o.gen].geo;
  const P = o.pitch;
  const cols = [];
  let row, xS, xN;
  if (geo === 'chain') {
    row = mode === 'down' ? columnRow(L) : Math.ceil(2 * (CHAIN.head + CHAIN.step * (L - 1) + CHAIN.tail) + 0.3);
    // 第一列离站：南边链头的建造盒西沿要让开站身（3.18）、喷的时候让开增产剂带（x = 5）和喷涂机前后两格；北边链头同样让开站身
    xS = Math.ceil(Math.max(o.spray ? 9 : 7, 6.287 / ew + 0.02, o.spray ? 5.183 + 3.104 / ew + 0.02 : 0));
    xN = Math.max(xS + Math.floor(P / 2), Math.ceil(6.684 / ew + 0.02));
  } else {
    row = mode === 'up' ? STAR.rowUp : STAR.row;
    xN = Math.ceil(Math.max(o.spray ? 9 : 8, 6.61 / ew + 0.02));
    xS = xN + STAR.stagger;
  }
  // 顺着带子的先后：同一个 k 南边那列（位）在前——人造恒星北排的分拣器靠南排那座供电，北排有的南排一定有
  const sides = mode === 'up' ? ['N'] : mode === 'down' ? ['S'] : ['S', 'N'];
  for (let r = 0; r < rows; r++) {
    const east = r % 2 === 0;
    for (let k = 0; k < m; k++) for (const side of sides) cols.push({ r, k, side, x: (side === 'S' ? xS : xN) + P * k, along: r * 1e6 + (east ? k : -k) * 2 + (side === 'N' ? 1 : 0) });
  }
  cols.sort((a, b) => a.along - b.along);
  const units = [];
  let left = n;
  for (const c of cols) {
    if (left <= 0) break;
    const Y = row * c.r;
    if (geo === 'chain') {
      const len = Math.min(L, left);
      left -= len;
      const south = c.side === 'S';
      const yaw = south ? 90 : 270;
      for (let k = 0; k < len; k++) {
        const u = { x: c.x, y: south ? Y - CHAIN.head - CHAIN.step * k : Y + CHAIN.head + CHAIN.step * k, yaw, r: c.r, by: Y, feeds: [] };
        linkChain(u, k ? units.length - 1 : 'belt', units, Y, ew);
        units.push(u);
      }
    } else {
      left--;
      const s = mode === 'up' ? STAR.upOnly : c.side === 'N' ? STAR.up : STAR.down;
      const u = { x: c.x, y: Y + s.dy, yaw: s.yaw, r: c.r, by: Y, feeds: [] };
      const drop = slotAt('star', u, 2, ew);
      u.feeds.push({ from: 'belt', fromSlot: -1, slot: 2, pick: [u.x, Y], drop, len: s.len });
      units.push(u);
    }
  }
  const lastX = (mode === 'down' ? xS : Math.max(xS, xN)) + P * (m - 1);
  const end = geo === 'chain' ? Math.ceil(3.501 / ew + 0.25) : Math.ceil(1.85 / ew + 0.25);
  return { rows, row, xL: PORT.dx, xR: lastX + end, end: !o.station && n === 1 ? 2 : end, units, mode, L };
}

/**
 * 火电要几条带时的排法：M 列（每列 L 台）分成几层，每层 m 列（最后一层是剩下的），每条带喂 per 列，往东每换一条带往北错一格。
 * 返回的字段同 layout()，另有 lanes: [{ slot 站口（没接站为 null）, path 经过的格 }]；接站时坐标以站中心为原点
 */
function steps(M, L, m, per, o) {
  const ew = o.zone.ew;
  const P = o.pitch;
  const lanes = []; // 从南到北：{ y, cols 喂的几列在这一层排第几 }
  for (let left = M, y = 0; left > 0; left -= m) {
    if (lanes.length) y = lanes.at(-1).y + columnRow(L);
    const here = Math.min(m, left);
    for (let c = 0; c < here; c += per) lanes.push({ y: y++, cols: Array.from({ length: Math.min(per, here - c) }, (_, i) => c + i) });
  }
  const low = Math.floor(-(CHAIN.head + CHAIN.step * (L - 1) + CHAIN.tail));
  const st = o.station ? stationLanes(lanes.map((l) => l.y), low, ew) : null;
  if (o.station && !st) return null;
  const sy = st?.sy ?? 0;
  // 第一列同 layout()；站东边有带子竖着走的，建造盒的西沿（离中心 3.104）还要让开它
  const x0 = Math.max(7, Math.ceil(6.287 / ew + 0.02), st?.right != null ? st.right + Math.ceil(3.287 / ew + 0.02) : 0);
  const units = [];
  const paths = lanes.map((lane, i) => {
    const y = lane.y - sy;
    for (const c of lane.cols) for (let k = 0; k < L; k++) {
      const u = { x: x0 + P * c, y: y - CHAIN.head - CHAIN.step * k, yaw: 90, r: i, by: y, feeds: [] };
      linkChain(u, k ? units.length - 1 : 'belt', units, y, ew);
      units.push(u);
    }
    const to = x0 + P * lane.cols.at(-1) + Math.round(0.8 / ew) + 1; // 最后一处取料再往外一格
    return st ? { slot: st.lanes[i].slot, path: lanePath(st.lanes[i], to) } : { slot: null, path: lanePath({ dx: PORT.dx, dy: y, s: y, t: y, x: null }, to) };
  });
  const g = { rows: Math.ceil(M / m), units, mode: 'steps', L, lanes: paths };
  g.node = nodeAt(o, paths);
  return g;
}

/** 几条带从站的几个口出来时，供电设施放在站边哪里：照原来的位置起依次试，底座碰不到带子的第一处（顶盘在带子、发电厂上方） */
function nodeAt(o, lanes) {
  if (!NODE_AT[o.power]) return null;
  const far = Math.ceil(5.93 / o.zone.ew + 0.02); // 配电站顶盘和站身东西向让开
  const spots = o.power === 'substation' ? [[0, 6], [0, -6], [-far, 0]] : [[2, 5], [2, -5], [-3, 5], [-3, -5], [-5, 0]];
  const [bx, by] = o.power === 'substation' ? [1.069, 1.194] : [0.239, 0.239];
  const free = ([x, y]) => lanes.every((l) => l.path.every(([a, b]) => Math.abs(a - x) * o.zone.ew >= bx + BELT_R || Math.abs(b - y) >= by + BELT_R));
  const [x, y] = spots.find(free) ?? spots.at(-1);
  return { x, y };
}

/** 送燃料的每条带：从哪个口出、经过哪些格 */
const lanesOf = (g) => g.lanes ?? [{ slot: PORT.slot, path: beltPath(g) }];
const nodeOf = (g, o) => (g.moved ? g.node : g.lanes ? g.node : NODE_AT[o.power]);

/**
 * 给物流站、喷涂机供电的那座塔（配电站）放在 (x, y) 行不行：碰不碰带子、增产剂带、发电厂、分拣器，离发电厂够不够 3.5 m，
 * 照这张图能贴到的最宽的格连不连得上发电厂、供不供得到物流站和喷涂机
 */
function nodeFits(g, o, { x, y }) {
  const ew = o.zone.ew;
  const sub = o.power === 'substation';
  const [hx, hy] = sub ? [1.069, 1.194] : [0.239, 0.239];
  const hits = (px, py, r) => Math.abs(px - x) * ew < hx + r && Math.abs(py - y) < hy + r;
  if (lanesOf(g).some((l) => l.path.some(([a, b]) => hits(a, b, BELT_R)))) return false;
  if (o.spray && PRO_PATH.some(([a, b]) => hits(a, b, BELT_R))) return false;
  if (o.station && Math.abs(x) * ew < (sub ? 5.93 : 3.44) && Math.abs(y) < (sub ? 5.93 : 3.44)) return false; // 站身（配电站顶盘 5.49 格见方）
  for (const u of g.units) {
    const [a, b, c, d] = bodyRect(o.gen, u, ew);
    if (x + hx / ew > a && x - hx / ew < b && y + hy > c && y - hy < d) return false;
    if (Math.hypot((x - u.x) * ew, y - u.y) < NODE_GAP) return false;
    if (u.feeds.some((f) => Math.abs(f.pick[0] - x) * ew < hx + SORTER_HW && y + hy > Math.min(f.pick[1], f.drop[1]) && y - hy < Math.max(f.pick[1], f.drop[1]))) return false;
  }
  const { cover, link } = powerReach(sub ? 'substation' : 'tesla');
  const wide = widestFor(o.zone.key, g.units); // 图更高就贴不到更宽的格，拿发电厂那几行算，只会偏严
  const far = (px, py) => Math.hypot((px - x) * wide, py - y);
  return (!o.station || far(0, 0) <= cover) && (!o.spray || far(COATER_X, 0) <= cover) && g.units.some((u) => far(u.x, u.y) <= link);
}
/** 原来的位置放不下、连不上时（填了几排 × 几列，带子和发电厂的样子多），在站周围找离原位最近的一处；还是没有就照原来的 */
function settleNode(g, o) {
  const at = nodeOf(g, o);
  if (!at || nodeFits(g, o, at)) return g;
  const spots = [];
  for (let x = -9; x <= 12; x++) for (let y = -9; y <= 9; y++) spots.push({ x, y, d: Math.hypot(x - at.x, y - at.y) });
  const spot = spots.sort((a, b) => a.d - b.d).find((p) => nodeFits(g, o, p));
  return spot ? { ...g, moved: true, node: { x: spot.x, y: spot.y } } : g;
}

/** 带子按流向的每一格：第 0 条带往东，到头往北拐上下一条，往西……（站口那节在最前）；最后一条带截到最远那台的取料处再往外 end 格 */
function beltPath(g) {
  const lastRow = g.rows - 1;
  const xs = g.units.filter((u) => u.r === lastRow).flatMap((u) => u.feeds.filter((f) => f.from === 'belt').map((f) => Math.round(f.pick[0])));
  const lastTo = !xs.length ? null : lastRow % 2 === 0 ? Math.min(g.xR, Math.max(...xs) + g.end) : Math.max(g.xL, Math.min(...xs) - g.end);
  const path = [];
  for (let r = 0; r < g.rows; r++) {
    const y = g.row * r;
    const east = r % 2 === 0;
    const from = east ? g.xL : g.xR;
    let to = east ? g.xR : g.xL;
    if (r === lastRow && lastTo != null) to = lastTo;
    const step = east ? 1 : -1;
    for (let x = from; east ? x <= to : x >= to; x += step) path.push([x, y, 0]);
    if (r < lastRow) for (let y1 = y + 1; y1 < y + g.row; y1++) path.push([to, y1, 0]);
  }
  return path;
}

/** 外框（宽、高、左下角）：站 7×7、带子、增产剂带、发电建筑的建造盒（东西按格宽放大）、供电设施 */
function extent(g, o) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const at = (xa, xb, ya, yb) => {
    x0 = Math.min(x0, Math.floor(xa + 1e-9));
    y0 = Math.min(y0, Math.floor(ya + 1e-9));
    x1 = Math.max(x1, Math.ceil(xb - 1e-9));
    y1 = Math.max(y1, Math.ceil(yb - 1e-9));
  };
  if (o.station) at(-3, 3, -3, 3);
  for (const l of lanesOf(g)) for (const [x, y] of l.path) at(x, x, y, y);
  if (o.spray) for (const [x, y] of PRO_PATH) at(x, x, y, y);
  for (const u of g.units) {
    const [a, b, c, d] = bodyRect(o.gen, u, o.zone.ew);
    at(a, b, c, d);
  }
  const s = nodeOf(g, o);
  const h = o.power === 'substation' ? 3 : 0;
  if (s) at(s.x - h, s.x + h, s.y - h, s.y + h);
  return singleExtent({ width: x1 - x0 + 1, height: y1 - y0 + 1, x0, y0 }, o, o.column ? g.units.length / o.column : g.units.length);
}

/** 小图不管长宽比：只排一条带（一层）、长边不超过 64 格，左栏也没设上限的，不再比别的形状 */
const free = (e, o) => o.maxAspect == null && Math.max(e.width, e.height) <= LANKY_FREE_LONG;
const boxOf = (e) => Math.max(e.width / 16, e.height / 9);

/** 火电上下两层的发电厂隔着上一层错开的那几条带，一层最多几条：再多就连不成一张电网 */
const stackOf = (o, L) => Math.floor(GENS[o.gen].link / CELL_M) - (columnRow(L) - CHAIN.step * (L - 1)) + 1;

/**
 * 火电一张放 n 台（一列 L 台）：perBelt 一条带喂得了几列。一条带够就只用一条、蛇形走几条；不够照 steps() 错开，
 * 带子用最少的条数，那样太细长或超出上限时才多用几条、多分几层。返回 { g, rows, m, L, mode }，放不下返回 null
 */
function columnsFor(n, L, perBelt, o) {
  const M = n / L;
  const one = M <= perBelt;
  if (!one && o.spray) return null;
  const need = Math.ceil(M / perBelt);
  const ports = o.station ? MAX_LANES : o.maxHeight; // 一条带至少占一行
  if (!one && need > ports) return null;
  const stack = stackOf(o, L);
  const count = (w) => Math.floor(M / w) * Math.ceil(w / perBelt) + Math.ceil((M % w) / perBelt); // 每层 w 列要几条带
  const shape = (most) => {
    let best = null;
    let last = 0;
    for (let rows = 1; rows <= M; rows++) {
      let m = Math.ceil(M / rows);
      while (!one && m < M && count(m) > most) m++;
      if (m === last || (!one && (count(m) > most || (m < M && Math.ceil(m / perBelt) > stack)))) continue;
      last = m;
      const g = one ? layout(n, L, rows, m, o, 'down') : steps(M, L, m, perBelt, o);
      if (!g || (one && !g.units.some((u) => u.r === rows - 1))) continue;
      const e = extent(g, o);
      if (o.maxHeight != null && e.height > o.maxHeight) break;
      const c = { g, rows: g.rows, m, L, mode: g.mode, box: boxOf(e), lanky: isLanky(e.width, e.height) };
      if (fits(e, o)) {
        if (rows === 1 && free(e, o)) return c;
        if (!best || c.box < best.box - 1e-9) best = c;
      }
      if (best && e.height / 9 >= e.width / 16) break; // 再多分只会更高
    }
    return best;
  };
  const few = shape(need);
  if (one || (few && !few.lanky)) return few;
  const more = shape(ports);
  return few && !(more && more.box < few.box - 1e-9) ? few : more;
}

/**
 * 人造恒星、聚变一张图放 n 台：人造恒星先试带北带南两排、放不下再试只排带北一排，挑带子条数，装得下、在上限以内、外接 16:9 框最小的（小图只排一条带）。
 * 聚变（用户 2026/12/05：首尾相接，「能接多长看分拣器多快」）：一条链能接几台就尽量接几台（不超过 maxL），只要整张还是横的
 * （宽不小于高）；每种链长各挑 16:9 框最小的带子条数，横的里面挑链最长的，都竖着才挑 16:9 框最小的
 */
function sizeFor(n, o, maxL) {
  const chain = GENS[o.gen].geo === 'chain';
  const bestOf = (L, mode) => {
    let best = null;
    const per = (mode === 'up' ? 1 : 2) * L;
    for (let rows = 1; rows <= 400; rows++) {
      const m = Math.ceil(n / (rows * per));
      const g = layout(n, L, rows, m, o, mode);
      if (!g.units.some((u) => u.r === rows - 1)) break; // 最后一条带上一台都没有：带子多了
      const e = extent(g, o);
      if (o.maxHeight != null && e.height > o.maxHeight) break;
      if (!fits(e, o)) continue;
      const box = boxOf(e);
      if (!best || box < best.box - 1e-9) best = { L, rows, m, mode, box, wide: e.width >= e.height };
      if (!chain && rows === 1 && free(e, o)) break;
    }
    return best;
  };
  if (!chain) return bestOf(1, 'both') ?? bestOf(1, 'up');
  const found = [];
  for (let L = 1; L <= Math.min(maxL, n); L++) {
    const g = layout(Math.min(n, 2 * L), L, 1, 1, o, 'both');
    if (o.maxHeight != null && extent(g, o).height > o.maxHeight) break; // 链再长只会更高
    const b = bestOf(L, 'both');
    if (b) found.push(b);
  }
  const wide = found.filter((b) => b.wide);
  if (wide.length) return wide.at(-1);
  return found.reduce((a, b) => (!a || b.box < a.box - 1e-9 ? b : a), null);
}

/** n 的约数里不超过 most 的，大的在前 */
const divisors = (n, most) => Array.from({ length: Math.min(n, most) }, (_, i) => Math.min(n, most) - i).filter((d) => n % d === 0);
/**
 * 填了几排 × 几列。火电：一列接 2～3 台分成几层（排数只能整除成更长的一条就接成一条），都在带子一边，一条带不够就多拉几条；
 * 聚变：双数排在带子两边各挂一半，单数排只挂一边，链尽量长；人造恒星：双数排带北带南各一排，单数排只排带北。
 * 返回 { g, rows, m, L, mode }，放不下返回 null
 */
function gridSize({ cols, rows }, o, cap, maxL) {
  const one = (L, lanes, mode) => ({ g: layout(cols * rows, L, lanes, cols, o, mode), rows: lanes, m: cols, L, mode });
  const chain = GENS[o.gen].geo === 'chain';
  if (!o.column) {
    if (rows % 2) return chain ? one(divisors(rows, maxL)[0], rows / divisors(rows, maxL)[0], 'down') : one(1, rows, 'up');
    const L = chain ? divisors(rows / 2, maxL)[0] : 1;
    return one(L, rows / 2 / L, 'both');
  }
  const short = divisors(rows, Math.min(COLUMN, maxL)), long = divisors(rows, maxL).filter((L) => L > COLUMN).reverse();
  for (const L of [...short.filter((d) => d > 1), ...long, 1]) {
    const layers = rows / L, perBelt = Math.floor(cap / L);
    if (!perBelt) continue;
    if (layers * cols <= perBelt) return one(L, layers, 'down');
    if (o.spray || layers * Math.ceil(cols / perBelt) > (o.station ? MAX_LANES : Infinity) || (layers > 1 && Math.ceil(cols / perBelt) > stackOf(o, L))) continue;
    const g = steps(layers * cols, L, cols, perBelt, o);
    if (g) return { g, rows: g.rows, m: cols, L, mode: g.mode };
  }
  return null;
}

/**
 * 燃料发电阵列。mw 要多少 MW（满负荷）；选项见 DEFAULTS（gen 建筑 2204 / 2211 / 2210、fuel 燃料物品 ID（不给用那种建筑的第一种）、
 * spray 燃料喷的增产剂 0~3、belt、sorter、station、pile、power 'tesla' | 'substation' | ''、warper、zone 建设纬度、maxWidth / maxHeight / maxAspect）。
 * 给了 grid = { cols, rows } 就不看 mw：正好 rows 排、每排 cols 台。
 * 一张图（一条带）放不下就分几份粘贴：返回其中一份。
 */
export function fuelArray(mw, opts = {}) {
  const o = optionsOf(DEFAULTS, opts);
  if (!o.station && !o.spray) o.power = ''; // 发电建筑自己给分拣器供电
  const G = GENS[o.gen] ?? GENS[2204];
  o.gen = G.id;
  o.fuel = G.fuels.includes(Number(o.fuel)) ? Number(o.fuel) : G.fuels[0];
  o.zone = zoneOpt(o.zone);
  o.maxHeight = Math.min(o.maxHeight ?? Infinity, o.zone.rows);
  o.maxWidth = Math.min(o.maxWidth ?? Infinity, o.zone.cells);
  o.pitch = Math.ceil(G.width / o.zone.ew + 0.1);
  const F = FUELS[o.fuel];
  const unit = perUnit(G.id, o.fuel, o.spray);
  // 火电一列 3 台；命令行的极地纬度带只有 15 行、放不下 3 台一列时少放（网页的两档不封顶）
  o.column = G.id === 2204 ? [COLUMN, 2, 1].find((L) => L === 1 || extent(layout(L, L, 1, 1, o, 'down'), o).height <= o.maxHeight) : 0;
  if (o.column && !o.station && !opts.grid && !Number.isFinite(o.maxHeight)) {
    // 赤道那档不封高、不接站又不限带子条数：封在那条带放得下的行数、16:9 的框里，再多就多贴几张
    o.maxHeight = latZone('equator').rows;
    o.maxWidth = Math.min(o.maxWidth, Math.floor((o.maxHeight * 16) / 9));
  }
  const lot = o.column || 1; // 台数凑成几的倍数
  const belt = BELTS[o.belt];
  const beltMin = belt.perMin * o.pile;
  const cap = Math.max(1, Math.floor(beltMin / unit.fuelPerMin + 1e-9));
  // 一条链：链头那两个分拣器要运整条链烧的燃料
  const sorterMin = SORTER_SPEED[o.sorter][1];
  const maxL = o.column || (G.geo === 'chain' ? Math.max(1, Math.floor((2 * sorterMin) / unit.fuelPerMin + 1e-9)) : 1);
  const perBelt = Math.floor(cap / lot); // 火电一条带喂得了几列（最慢的带、烧煤也有 2 列）
  // 一张最多几台：火电可以多拉几条带，站口、喷涂机限着条数
  const most = !o.column ? cap : perBelt * lot * (o.spray ? 1 : o.station ? MAX_LANES : o.maxHeight);
  const sizeOf = (k) => (o.column ? columnsFor(k, o.column, perBelt, o) : sizeFor(k, o, maxL));
  const sorterMax = Math.max(1, Math.floor((2 * sorterMin) / unit.fuelPerMin + 1e-9));
  const fixed = opts.grid ? gridBlock(opts.grid, !o.column ? cap : cap * (o.spray ? 1 : o.station ? MAX_LANES : latZone('equator').rows), (b) => gridSize(b, o, cap, sorterMax)) : null;
  if (opts.grid && !fixed) throw new Error(`${G.name}：这几排几列排不出来。`);
  const need = fixed ? fixed.need : Math.ceil(Math.max(1, Math.ceil(mw / unit.mw - 1e-9)) / lot) * lot;
  const share = (k) => Math.ceil(need / lot / k) * lot;
  let copies = fixed ? fixed.copies : Math.max(1, Math.ceil(need / most));
  let n = fixed ? need / copies : share(copies);
  let size = fixed ? fixed.got : sizeOf(n);
  while (!size && n > lot) {
    copies++;
    n = share(copies);
    size = sizeOf(n);
  }
  if (!size) throw new Error(`${G.name}阵列在「建设纬度」${o.zone.name}放不下：一台连着带子、物流站就超出那里的纬度带（${o.zone.rows} 行）。`);
  const g = settleNode(size.g ?? layout(n, size.L, size.rows, size.m, o, size.mode), o);

  // ---------- 记录 ----------
  const { B, add, base, station, spray, chain: chainFrom } = records(o);
  const st = station(o.fuel, lanesOf(g)[0].slot, PRO_SLOT);
  const beltAt = new Map();
  const lanes = lanesOf(g);
  for (const { slot, path } of lanes) {
    if (st) st.parameters.slots[slot] = { dir: 1, storageIdx: 1 };
    const list = chainFrom(st, path, slot, o.fuel);
    path.forEach(([x, y], i) => beltAt.set(`${x},${y}`, list[i]));
  }
  spray(st);
  const gens = g.units.map((u) => add(base(G.id, G.model, u.x, u.y, u.yaw)));
  // 链头负担整列，越往后要搬的越少。两根分拣器均分同一段，不改链长。
  const load = g.units.map(() => unit.fuelPerMin);
  for (let i = g.units.length - 1; i >= 0; i--) {
    const from = g.units[i].feeds[0].from;
    if (from !== 'belt') load[from] += load[i];
  }
  g.units.forEach((u, i) => {
    for (const f of u.feeds) {
      const src = f.from === 'belt' ? beltAt.get(`${Math.round(f.pick[0])},${u.by}`) : gens[f.from];
      if (!src) throw new Error(`${G.name}阵列：(${Math.round(f.pick[0])},${u.by}) 没有带子`);
      const syaw = f.drop[1] > f.pick[1] ? 0 : 180;
      const sorter = feedSorter(o, f.len, load[i] / u.feeds.length);
      const so = add(base(sorter, SORTER_MODEL[sorter], f.pick[0], f.pick[1], syaw));
      so.localOffset = [{ x: f.pick[0], y: f.pick[1], z: 0 }, { x: f.drop[0], y: f.drop[1], z: 0 }];
      so.parameters = { length: f.len };
      Object.assign(so, { inputObjIdx: src.index, inputFromSlot: f.fromSlot, inputToSlot: 1, outputObjIdx: gens[i].index, outputToSlot: f.slot, outputFromSlot: 0 });
    }
  });
  const node = nodeOf(g, o);
  if (node) add(base(o.power === 'substation' ? SUB : TESLA, o.power === 'substation' ? 68 : 44, node.x, node.y));

  // ---------- 平移到从 0 开始、外框 ----------
  const ext = extent(g, o);
  for (const b of B) for (const q of b.localOffset) { q.x -= ext.x0; q.y -= ext.y0; }
  const { width, height } = ext;
  const s = SPRAY[o.spray];
  const peak = n * unit.mw;
  const fuelPerMin = n * unit.fuelPerMin;
  const proPerMin = o.spray ? fuelPerMin / SPRAYS[o.spray] : 0;
  const chains = G.geo === 'chain';
  const bp = {
    header: {
      layout: 10,
      icons: [G.id, o.fuel, 0, 0, 0],
      time: new Date(),
      gameVersion: GAME_VERSION,
      shortDesc: opts.title ?? `${G.name}阵列 ${Math.round(peak)} MW`,
      desc: `${width}×${height} 格；${G.name} ${n} 台，烧${F.name}${o.spray ? `（喷${s.name}）` : ''}，满负荷 ${Math.round(peak)} MW，每分钟烧 ${+fuelPerMin.toFixed(2)} 个。dsp-handcraft 生成`,
    },
    version: 2,
    cursorOffset: { x: Math.floor(width / 2), y: Math.floor(height / 2) },
    cursorTargetArea: 0,
    dragBoxSize: { x: width, y: height },
    primaryAreaIdx: 0,
    areas: [{ index: 0, parentIndex: -1, tropicAnchor: 0, areaSegments: 200, anchorLocalOffset: { x: 0, y: 0 }, size: { x: width, y: height } }],
    buildings: B,
  };
  const stName = o.station === 'pls' ? '行星内物流站' : '星际物流站';
  const r2 = (v) => +v.toFixed(2);
  const sprayText = !o.spray ? '' : F.productive ? `，${F.name}喷了${s.name}每台多发 ${Math.round(EXTRA[o.spray] * 100)}%、烧得一样快` : `，${F.name}只能加速，喷了${s.name}功率和烧得都 ×${s.speed}`;
  const notes = !st ? beltNotes(copies) : [
    `每台${G.name}烧${F.name}满负荷 ${r2(unit.mw)} MW、每分钟 ${r2(unit.fuelPerMin)} 个${F.double ? '（人造恒星烧奇异湮灭燃料棒功率翻倍）' : ''}${sprayText}；${n} 台满负荷 ${Math.round(peak)} MW，每分钟烧 ${r2(fuelPerMin)} 个。用电少的时候按用多少烧多少。`,
    o.column
      ? `每列 ${size.L} 台首尾相接，都朝一边：第一台从带上取料，后面的从前一台取。`
      : chains && !o.autoSorter
      ? `首尾相接：每条链只有链头从带上取料，后面每台用两个分拣器从上一台取燃料；这张一条链 ${size.L} 台（两个${SORTER_NAME[o.sorter]}每分钟运 ${2 * sorterMin} 个，最多接 ${maxL} 台）。`
      : '',
    zoneNote(G.name, o.pitch, height, o.zone),
    o.spray
      ? `${stName}需求${F.name}和${s.name}（${o.station === 'pls' ? '本地' : '本地、星际都是'}），站口后面那台喷涂机给燃料喷上，增产剂每分钟约 ${r2(proPerMin)} 个。`
      : `${stName}需求${F.name}（${o.station === 'pls' ? '本地' : '本地、星际都是'}）。`,
    `${G.name}自己就是电线杆，彼此连成一张网、也给分拣器供电；${o.power ? `${g.lanes ? '站边' : '站北'}那座${o.power === 'substation' ? '卫星配电站' : '电力感应塔'}给物流站${o.spray ? '和喷涂机' : ''}供电，` : '没放供电设施，物流站要自己接电；'}挨着你的电网贴上，发的电就并进去。`,
  ].filter(Boolean);
  if (st && size.mode === 'up' && !fixed) notes.splice(1, 0, `「建设纬度」${o.zone.name}的纬度带只有 ${o.zone.rows} 行，放不下带南那一排：每条带只在北边排一排。`);
  if (st && lanes.length > 1) notes.splice(1, 0, `一条${belt.name}、物流站出货叠 ${o.pile} 层每分钟运 ${beltMin} 个，够 ${perBelt} 列。这张用 ${lanes.length} 条带，每换一条往右上错一格。`);
  if (!st && lanes.length > 1) notes.push(`${lanes.length} 条带都要接${F.name}。`);
  if (o.station && copies > 1) notes.unshift(o.column ? `要 ${need} 台，分 ${copies} 份粘贴，每份 ${n} 台。` : `要 ${need} 台；一条${belt.name}、物流站出货叠 ${o.pile} 层每分钟运 ${beltMin} 个，一张图最多 ${cap} 台，分 ${copies} 份粘贴，每份 ${n} 台。`);
  const legend = !st ? '' : [
    o.column
      ? `图中 A 是${G.name}（先画成方块），${F.name}带从物流站出来，发电厂都挂在带子一边，每列第一台从带上取料、后面的从前一台取`
      : chains
      ? `图中 A 是${G.name}（先画成方块），一条${F.name}带从物流站出来蛇形走完，带南带北挂着一条条链，链头从带上取料、后面每台从上一台取`
      : `图中 A 是${G.name}（先画成方块），一条${F.name}带从物流站出来蛇形走完，${size.mode === 'up' ? '带北一排' : '带北、带南各一排'}，每台一个分拣器取料`,
    o.power === 'substation' ? '黄框是卫星配电站' : o.power === 'tesla' ? '黄圈是电力感应塔' : '',
    o.spray ? '站口后面的菱形是喷涂机，增产剂带从站南边绕过来、坡上第 1 层接到它背后（在 L2、L3 查看）' : '',
  ].filter(Boolean).join('；') + '。';
  return {
    str: toStr(bp), bp, width, height, units: n, gen: G.id, fuel: o.fuel, copies, need, per: unit.mw, mw: peak, rows: size.rows, m: size.m, L: size.L, maxL, mode: size.mode,
    lanes: lanes.length, pitch: o.pitch, notes, legend, spray: o.spray, sprayMode: F.productive ? 'extra' : 'speed', power: o.power, station: o.station, sorter: o.sorter, cap, narrow: o.zone.ew, zone: o.zone.key,
    feedId: o.fuel, feedPerMin: fuelPerMin, lanePerMin: g.lanes && lanes.map((_, i) => g.units.filter((u) => u.r === i).length * unit.fuelPerMin), fuelPerUnit: unit.fuelPerMin, proPerMin, subs: o.power === 'substation' ? 1 : 0, towers: o.power === 'tesla' ? 1 : 0,
    sorters: B.filter((b) => SORTER_MODEL[b.itemId]).length,
  };
}
const SORTER_NAME = { 2011: '分拣器', 2012: '高速分拣器', 2013: '极速分拣器', 2014: '集装分拣器' };

/**
 * 蓝图生成器画图用的模型（字段同 ejectorModel）：发电建筑按排（同一个 y）一组、字母 A，分拣器从燃料带那节（或上一台）取料送进去，
 * 供电设施、物流站、燃料带、增产剂带和喷涂机
 */
export function fuelModel(r) {
  const B = r.bp.buildings;
  const G = GENS[r.gen];
  const F = FUELS[r.fuel];
  const P = (b) => ({ x: Math.round(b.localOffset[0].x), y: Math.round(b.localOffset[0].y) });
  const byY = new Map();
  for (const e of B.filter((b) => b.itemId === G.id)) {
    const p = P(e);
    if (!byY.has(p.y)) byY.set(p.y, { xs: [], yaw: e.yaw[0] });
    byY.get(p.y).xs.push(p.x);
  }
  // 火电、聚变朝东、朝西：东西 6.6、南北 3.3，框中心比建筑中心偏北（朝东）/ 偏南（朝西）0.48；人造恒星画外接的十字 6.84 见方
  const box = (yaw) => (G.geo === 'chain' ? { w: 6.4, h: 3.1, dy: Math.round(yaw) === 270 ? -0.48 : 0.48 } : { w: 6.6, h: 6.6, dy: 0 });
  const rows = [...byY]
    .sort((a, b) => a[0] - b[0])
    .map(([cy, { xs, yaw }]) => ({ cy, groups: [{ id: `g${cy}`, letter: 'A', item: F.name, factory: G.name, kind: 'generator', sub: { 2204: 'thermal', 2211: 'fusion', 2210: 'star' }[G.id], ...box(yaw), count: xs.length, centers: xs.sort((a, b) => a - b), below: 2, above: 2 }] }));
  const sorters = B.filter((b) => b.itemId >= 2011 && b.itemId <= 2014).map((s) => ({ x: s.localOffset[0].x, y0: s.localOffset[1].y, y1: s.localOffset[0].y, io: 'in', itemId: r.fuel, factoryItem: F.name, len: s.parameters?.length ?? 1 }));
  const st = B.find(isStation);
  const pro = PRO[r.spray];
  const routes = B.filter((b) => isBelt(b) && b.inputObjIdx === (st?.index ?? -1)).map((h) => {
    const cells = [];
    for (let b = h; isBelt(b); b = b.outputObjIdx >= 0 ? B[b.outputObjIdx] : null) cells.push([P(b).x, P(b).y, Math.max(0, Math.round(b.localOffset[0].z * 2))]);
    return { itemId: !st ? h.parameters.iconId : h.inputFromSlot === PRO_SLOT ? pro : r.fuel, cells, inPort: !st, outPort: false };
  });
  const sub = r.power === 'substation';
  const reach = powerReach(sub ? 'substation' : 'tesla');
  return {
    width: r.width,
    height: r.height,
    rotated: false,
    origin: { x: 0, y: 0 },
    rows,
    items: { [r.fuel]: { name: F.name, letter: 'f', rate: r.feedPerMin }, ...(pro ? { [pro]: { name: SPRAY[r.spray].name, letter: 'p', rate: r.proPerMin } } : {}) },
    segments: [],
    legs: [],
    sorters,
    power: r.power ? { name: sub ? '卫星配电站' : '电力感应塔', size: sub ? 3 : 1, cover: reach.cover, nodes: B.filter((b) => b.itemId === (sub ? SUB : TESLA)).map(P) } : null,
    stations: st ? [P(st)] : [],
    stubs: [],
    routes,
    devices: B.filter((b) => b.itemId === COATER).map((b) => ({ ...P(b), kind: 'coater', yaw: b.yaw[0] })),
    streets: [],
    trunk: null,
  };
}

/**
 * 燃料发电阵列的独立检查：只读蓝图字符串。
 * 带子：从物流站的口出来一节接一节；送燃料的只有一条，火电可以有几条（同一种燃料，每条都有发电厂从上面取；喷增产剂时照旧只有一条）；燃料对得上建筑（火电烧能烧的、聚变烧氘核燃料棒、人造恒星烧反物质 / 奇异湮灭燃料棒）。
 * 分拣器：南北向；从燃料带上取（取料那头在带子那一行、离带子那节不到半格）或从同一种发电建筑的口取，送进发电建筑的口；两头对准量过的口
 *   （南北那一维差不过 0.01 格；东西那一维是米，按 [narrow, 1] 里某个格宽对得上就算）；长度：两头不到 1.7 格算长 1（用户的火电组 1.62 格写的长 1），
 *   再长按四舍五入；取料处不重复、分拣器之间不撞。每台发电建筑都有分拣器喂、喂它的都从同一处来（燃料带或同一台），顺着喂回去能到燃料带；
 *   每个分拣器运的燃料（它后面那几台烧的，几个分拣器均分）不超过它的速度（plan/sorters.js 的 SORTER_SPEED）。
 * 碰撞：建造盒两两、带子压建筑，赤道和 narrow（这一片最窄的格宽）各查一遍（同 check.js 的 checkLaunchArray）。
 * 供电：发电建筑、电力感应塔、卫星配电站都是电线杆（各自的覆盖、连接半径，两座连得上按两者连接距离大的那个），连成一张网；
 *   分拣器取料那头都在某座的覆盖里；放了塔或配电站时物流站、喷涂机、全息信标也要在覆盖里。供电设施中心距不小于 3.5 m。
 * 火电：都朝一个方向，从带上取料的都在带子同一边。
 * 运力：每条带喂的那几台每分钟烧的燃料不超过它运得过来的（带速 × 站出货叠几层）。
 */
export function checkFuelArray(str, { narrow = null, zone = null } = {}) {
  const bp = fromStr(str.trim());
  narrow ??= 0.829;
  const B = bp.buildings;
  const errors = [];
  const err = (m) => errors.length < 100 && errors.push(m);
  const P = (b, k = 0) => b.localOffset[k];
  B.forEach((b, i) => {
    if (b.index !== i) err(`建筑 ${i} 的 index 为 ${b.index}`);
    for (const k of ['outputObjIdx', 'inputObjIdx']) if (b[k] < -1 || b[k] >= B.length) err(`建筑 ${i} 的 ${k}=${b[k]} 越界`);
    const p = P(b);
    if (b.itemId !== 2401 && (p.x < 0 || p.y < 0 || p.x >= bp.dragBoxSize.x || p.y >= bp.dragBoxSize.y)) err(`建筑 ${i} 在 (${p.x},${p.y})，超出 ${bp.dragBoxSize.x}×${bp.dragBoxSize.y}`);
  });
  const of = (f) => B.filter(f);
  const isSorter = (b) => !!b && b.itemId >= 2011 && b.itemId <= 2014;
  const kinds = Object.keys(GENS).map(Number).filter((id) => B.some((b) => b.itemId === id));
  if (kinds.length !== 1) err(kinds.length ? '几种发电建筑混着放了' : '没有发电建筑');
  const G = GENS[kinds[0]] ?? GENS[2204];
  const gens = of((b) => b.itemId === G.id);
  const belts = of(isBelt);
  const stations = of(isStation);
  if (stations.length > 1) err(`物流站 ${stations.length} 座（应为 1 座）`);
  const st = stations[0];

  // ---------- 带子 ----------
  const many = G.id === 2204 && !B.some((b) => b.itemId === COATER);
  const chains = checkChains(B, belts, st, err, many);
  const fuelChains = chains.filter((c) => FUELS[c.item]);
  if (many ? !fuelChains.length : fuelChains.length !== 1) err(`物流站送燃料的带子 ${fuelChains.length} 条（应为 1 条）`);
  if (new Set(fuelChains.map((c) => c.item)).size > 1) err('几条燃料带送的不是同一种燃料');
  const fuel = fuelChains[0]?.item;
  if (fuel && !G.fuels.includes(fuel)) err(`${G.name}不烧${FUELS[fuel].name}`);
  const fuelOf = new Map(fuelChains.flatMap((c, i) => c.list.map((b) => [b.index, i]))); // 带子 → 第几条燃料带
  const at = new Map();
  for (const t of belts) {
    const k = `${P(t).x},${P(t).y},${P(t).z}`;
    if (at.has(k)) err(`传送带 ${at.get(k)} 和 ${t.index} 重叠于 ${k}`);
    at.set(k, t.index);
  }

  // ---------- 碰撞 ----------
  const solids = of((b) => BOXES[b.itemId]);
  const portNear = new Set(chains.flatMap((c) => c.list.slice(0, 3).map((b) => b.index)));
  for (const ratio of [1, narrow]) {
    const tag = ratio === 1 ? '赤道' : `格宽 ${+ratio.toFixed(3)}`;
    for (let i = 0; i < solids.length; i++) {
      const a = solids[i];
      for (let j = i + 1; j < solids.length; j++) {
        const b = solids[j];
        if (Math.abs(P(a).x - P(b).x) * ratio > 14 || Math.abs(P(a).y - P(b).y) > 14) continue;
        const hit = boxesOf(a).some((p) => boxesOf(b).some((q) =>
          Math.abs((P(a).x - P(b).x) * ratio + p.x - q.x) < p.hx + q.hx && Math.abs(P(a).y + p.y - P(b).y - q.y) < p.hy + q.hy && p.z0 < q.z1 && q.z0 < p.z1));
        if (hit) err(`${tag}：建筑 ${a.index}（${a.itemId}）和 ${b.index}（${b.itemId}）相撞`);
      }
      for (const t of belts) {
        if (isStation(a) && portNear.has(t.index)) continue;
        if (Math.abs(P(a).x - P(t).x) * ratio > 8 || Math.abs(P(a).y - P(t).y) > 8) continue;
        const z = beltZ(t);
        const hit = boxesOf(a).some((p) =>
          Math.abs((P(a).x - P(t).x) * ratio + p.x) < p.hx + BELT_R && Math.abs(P(a).y + p.y - P(t).y) < p.hy + BELT_R && p.z0 < z + BELT_R && z - BELT_R < p.z1);
        if (hit) err(`${tag}：传送带 ${t.index} (${P(t).x},${P(t).y}) 压在建筑 ${a.index}（${a.itemId}）上`);
      }
    }
  }

  // ---------- 分拣器 ----------
  const pose = SLOT_POSE[G.geo];
  /** 分拣器那头 p 对不对得上建筑 e 的口 slot：南北那一维差不过 0.01；东西那一维的米按 [narrow, 1] 里的格宽折成格 */
  const onSlot = (p, e, slot) => {
    const sp = pose[slot];
    if (!sp) return false;
    const [tx, ty] = turn(sp[0], sp[1], e.yaw[0]);
    if (Math.abs(p.y - (P(e).y + ty)) > 0.01) return false;
    const dx = p.x - P(e).x;
    if (Math.abs(tx) < 1e-6) return Math.abs(dx) <= 0.01;
    return Math.sign(dx) === Math.sign(tx) && Math.abs(dx) >= Math.abs(tx) - 0.06 && Math.abs(dx) <= Math.abs(tx) / narrow + 0.06;
  };
  const feeds = new Map(); // 发电建筑 → 喂它的分拣器
  const outs = new Map(); // 发电建筑 → 从它取料的分拣器
  const starts = new Map();
  for (const s of of(isSorter)) {
    const t = B[s.inputObjIdx];
    const e = B[s.outputObjIdx];
    if (!e || e.itemId !== G.id) { err(`分拣器 ${s.index} 没送进${G.name}`); continue; }
    if (isBelt(t)) {
      if (!fuelOf.has(t.index)) { err(`分拣器 ${s.index} 不是从燃料带上取料`); continue; }
      if (Math.abs(P(s).y - P(t).y) > 0.01 || Math.abs(P(s).x - P(t).x) > 0.5 + 1e-9) err(`分拣器 ${s.index} 取料那头不在带子 ${t.index} 上`);
    } else if (t?.itemId === G.id) {
      if (!onSlot(P(s), t, s.inputFromSlot)) err(`分拣器 ${s.index} 取料那头 (${P(s).x.toFixed(3)},${P(s).y.toFixed(3)}) 没对准${G.name} ${t.index} 的 ${s.inputFromSlot} 号口`);
      if (!outs.has(t.index)) outs.set(t.index, []);
      outs.get(t.index).push(s);
    } else { err(`分拣器 ${s.index} 不是从燃料带或${G.name}取料`); continue; }
    if (!pose[s.outputToSlot]) err(`分拣器 ${s.index} 送进${G.name}的 ${s.outputToSlot} 号口（没量过这个口）`);
    else if (!onSlot(P(s, 1), e, s.outputToSlot)) err(`分拣器 ${s.index} 送料那头 (${P(s, 1).x.toFixed(3)},${P(s, 1).y.toFixed(3)}) 没对准${G.name} ${e.index} 的 ${s.outputToSlot} 号口`);
    if (Math.abs(P(s, 1).x - P(s).x) > 0.01) err(`分拣器 ${s.index} 不是南北向的`);
    const dir = P(s, 1).y > P(s).y ? 0 : 180;
    if (Math.round(((s.yaw[0] % 360) + 360) % 360) !== dir) err(`分拣器 ${s.index} 朝向 ${s.yaw[0]}，应朝${dir ? '南' : '北'}`);
    const len = Math.hypot(P(s, 1).x - P(s).x, P(s, 1).y - P(s).y);
    const want = len < 1.7 ? 1 : Math.round(len);
    if (s.parameters?.length !== want) err(`分拣器 ${s.index} 长度 ${s.parameters?.length}，两头相距 ${len.toFixed(2)}`);
    if (!feeds.has(e.index)) feeds.set(e.index, []);
    feeds.get(e.index).push(s);
    const k = `${P(s).x.toFixed(2)},${P(s).y.toFixed(2)}`;
    if (starts.has(k)) err(`分拣器 ${starts.get(k)} 和 ${s.index} 从同一处取料`);
    starts.set(k, s.index);
  }
  // 每台：有分拣器喂、都从同一处来，顺着喂回去能到燃料带；每个分拣器运的不超过它的速度
  const spray = PRO.indexOf(chains.find((c) => PRO.includes(c.item))?.item);
  const perMinOf = fuel && G.fuels.includes(fuel) ? perUnit(G.id, fuel, Math.max(0, spray)).fuelPerMin : 0;
  // 喂 e 的那一处：上一台的编号，或 'belt'；几个分拣器不是从同一处（同一条带）取的返回 null
  const srcOf = (e) => {
    const list = feeds.get(e.index) ?? [];
    const from = new Set(list.map((s) => (isBelt(B[s.inputObjIdx]) ? `带${fuelOf.get(s.inputObjIdx)}` : s.inputObjIdx)));
    if (from.size !== 1) return null;
    const [src] = from;
    return typeof src === 'string' ? 'belt' : src;
  };
  const fedBy = fuelChains.map(() => 0); // 每条燃料带喂了几台
  for (const e of gens) {
    const list = feeds.get(e.index) ?? [];
    if (!list.length) { err(`${G.name} ${e.index} 没有分拣器喂`); continue; }
    const src = srcOf(e);
    if (src == null) { err(`${G.name} ${e.index} 的几个分拣器不是从同一处取料`); continue; }
    let cur = e;
    for (let guard = 0; srcOf(cur) !== 'belt'; guard++) {
      const up = srcOf(cur);
      if (up == null || guard > gens.length) { err(`${G.name} ${e.index} 顺着喂回去到不了燃料带`); cur = null; break; }
      cur = B[up];
    }
    if (cur) fedBy[fuelOf.get(feeds.get(cur.index)[0].inputObjIdx)]++;
  }
  fedBy.forEach((n, i) => { if (!n) err(`第 ${i + 1} 条燃料带没有${G.name}取料`); });
  if (G.id === 2204) {
    if (new Set(gens.map((e) => ((Math.round(e.yaw[0]) % 360) + 360) % 360)).size > 1) err(`${G.name}朝向不一致`);
    const side = new Set(of(isSorter).filter((s) => isBelt(B[s.inputObjIdx])).map((s) => Math.sign(P(s, 1).y - P(s).y)));
    if (side.size > 1) err(`${G.name}有的在带子这边、有的在那边`);
  }
  if (perMinOf) {
    // 一台和它后面那几台烧的，由喂它的几个分拣器均分
    const total = (e, seen2 = new Set()) => {
      if (seen2.has(e.index)) return 0;
      seen2.add(e.index);
      let v = perMinOf;
      for (const s of outs.get(e.index) ?? []) {
        const nx = B[s.outputObjIdx];
        if (nx && srcOf(nx) === e.index && !seen2.has(nx.index)) v += total(nx, seen2);
      }
      return v;
    };
    for (const e of gens) {
      const list = feeds.get(e.index) ?? [];
      if (!list.length) continue;
      const need = total(e);
      for (const s of list) {
        const speed = SORTER_SPEED[s.itemId]?.[s.parameters?.length ?? 1] ?? 0;
        if (need / list.length > speed + 1e-6) err(`分拣器 ${s.index} 每分钟要运 ${+(need / list.length).toFixed(1)} 个，它只运得了 ${speed} 个（这条链接太长了）`);
      }
    }
  }
  const bars = of(isSorter).map((s) => {
    const a = P(s, 0), b = P(s, 1);
    return { s, lo: Math.min(a.y, b.y) + SORTER_TRIM, hi: Math.max(a.y, b.y) - SORTER_TRIM, c: a.x };
  });
  for (const ratio of [1, narrow]) {
    for (let i = 0; i < bars.length; i++) for (let j = i + 1; j < bars.length; j++) {
      const p = bars[i], q = bars[j];
      if (Math.abs(p.c - q.c) * ratio < 2 * SORTER_HW && Math.min(p.hi, q.hi) - Math.max(p.lo, q.lo) > 0) err(`${ratio === 1 ? '赤道' : `格宽 ${+ratio.toFixed(3)}`}：分拣器 ${p.s.index} 和 ${q.s.index} 相撞`);
    }
  }

  // ---------- 喷涂机 ----------
  checkCoaters(B, chains, fuelChains[0], '燃料', err);

  // ---------- 供电 ----------
  const subs = of((b) => b.itemId === SUB);
  const towers = of((b) => b.itemId === TESLA);
  const reachM = { [SUB]: { cover: 26, link: 53 }, [TESLA]: { cover: 10, link: 22 }, [G.id]: { cover: G.cover, link: G.link } };
  const nodes = [...gens, ...subs, ...towers].map((b) => ({ b, cover: reachM[b.itemId].cover / CELL_M, link: reachM[b.itemId].link / CELL_M }));
  const dist = powerDistance(bp, zone);
  const covered = (p) => nodes.some((q) => dist(P(q.b), p) <= q.cover + 1e-9);
  for (const s of of(isSorter)) if (!covered(P(s))) err(`分拣器 ${s.index} 取料那头不在供电范围内`);
  if (subs.length + towers.length) {
    if (st && !covered(P(st))) err('物流站不在供电范围内');
    for (const c of of((b) => b.itemId === COATER)) if (!covered(P(c))) err(`喷涂机 ${c.index} 不在供电范围内`);
    for (const c of of((b) => b.itemId === 2401)) if (!covered(P(c))) err(`全息信标 ${c.index} 不在供电范围内`);
  }
  if (nodes.length) {
    const reached = new Set([0]);
    for (const todo = [0]; todo.length; ) {
      const i = todo.pop();
      nodes.forEach((q, j) => {
        if (reached.has(j)) return;
        if (dist(P(nodes[i].b), P(q.b)) <= Math.max(nodes[i].link, q.link) + 1e-9) {
          reached.add(j);
          todo.push(j);
        }
      });
    }
    if (reached.size !== nodes.length) err(`电线杆（${G.name}、塔、配电站）有 ${nodes.length - reached.size} 座和其余的连不上`);
    for (const ratio of [1, narrow]) for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = P(nodes[i].b), b = P(nodes[j].b);
      if (Math.hypot((a.x - b.x) * ratio, a.y - b.y) < NODE_GAP) err(`${ratio === 1 ? '赤道' : `格宽 ${+ratio.toFixed(3)}`}：供电设施 ${nodes[i].b.index} 和 ${nodes[j].b.index} 离得不到 3.5 m`);
    }
  }

  // ---------- 运力 ----------
  fuelChains.forEach((c, i) => checkCapacity(c, st, fedBy[i] * perMinOf, err));
  return { ok: errors.length === 0, errors, stats: { buildings: B.length, gens: gens.length, sorters: of(isSorter).length, belts: belts.length, substations: subs.length, towers: towers.length, coaters: of((b) => b.itemId === COATER).length } };
}
