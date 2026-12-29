// 全息信标（物品 2401）：往蓝图里加一座，名称、说明写这条线的概要，贴进游戏后在星球上、标记面板里看得到。
// 文字存在建筑的 content 里（游戏 0.10.35 的 -102 格式，见 parser.js）：关键词、标签、名称、说明四段用换行隔开，
// 每段里的反斜杠、换行转义成 \\、\n（BuildingParameters.ContentEscape）。参数 2048 个：0 颜色（游戏 256 色调色板的编号）、
// 1 投影高度 ×100（游戏限 5～37.5 m）、2 投影半径 ×100（限 0～5）、3 可见范围（2 本星球）、4 显示详细程度（2 只显示标题）、
// 5 标识图标（物品编号）、6 联动 IP、7 黑雾吸引，47 说明的字数，48 起每个字的颜色（-2，游戏里存的蓝图就是这样）。
// MarkerComponent.SetPCState 的高度 × 0.08 + 0.2 × 半径² − 0.45（限 0.5～7.55）是功耗倍率。
// PowerConsumerComponent.SetRequiredEnergy 用倍率算每 tick 的能量，面板再乘 60 和供电比例显示瓦数。
// 放在电力感应塔、卫星配电站够得着的空格上。
// 放哪（用户 2026/12/05）：有带的优先左下角、周围 3×3 都空的格子（信标只占 1 格，四周空着才看得见）；无带蓝图放在传送带附近。
// 投影高度（用户 2026/12/05）：照蓝图大小，大的拉远看，投影跟着高；物流站这些高建筑（星际站顶 34 m、行星站 26 m，碰撞框）
// 挨得近会挡住投影，挑格子时躲开，躲不开就把投影抬到看得见。
import { fromStr, toStr } from '../vendor/codec/parser.js';
import { BUILDING_BODY } from '../gamedata.js';
import { solidOf } from '../emit/latitude.js';

export const BEACON_ID = 2401;
const BEACON_MODEL = 664;
const MAX_COMMENT = 2048 - 48;
/** 没收到流量信号前用浅灰，避免和达标、未达标混淆。半径 1.5、本星球可见、只显示标题；高度见 heightFor */
const LOOK = { color: 255, radius: 1.5, visibility: 2, detail: 2 };
const CELL_M = 1.2567; // 赤道上一格几米（碰撞框数据里格和米的比）
/**
 * 会挡投影的高建筑：顶多高（米，游戏碰撞框）；BUILDING_BODY 里没有的给个占地边长（格）
 */
const TALL = { 2104: { top: 34 }, 2103: { top: 26 }, 2316: { top: 14.6, w: 9 }, 2310: { top: 13 }, 2210: { top: 10.3, w: 6.8 }, 2314: { top: 9, w: 3.6 }, 2212: { top: 7 }, 2309: { top: 6.6 } };
/**
 * 信标离供电设施最远几格：覆盖半径按中心点判（plan/power.js 的 powerReach，实测），电力感应塔 10 m、配电站 26 m 在赤道折 7.96、20.7 格，
 * 各留半格；东西向按能贴到的最宽格折算（game-rules 第 9 条）。
 */
const REACH = { 2201: 7.4, 2202: 7.4, 2212: 20.2 };
const isBelt = (id) => id >= 2001 && id <= 2003;

const escape = (s) => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n');
const unescape = (s) => s.replace(/\\([\\n])/g, (_, c) => (c === 'n' ? '\n' : '\\'));

/** 信标 content 拆成四段（读别人的蓝图用） */
export function beaconText(content) {
  const [word = '', tags = '', name = '', ...rest] = String(content ?? '').split('\n');
  return { word: unescape(word), tags: unescape(tags), name: unescape(name), comment: unescape(rest.join('\n')) };
}

/** 改本站生成的信标中的一整行。游戏按未转义的说明长度逐字存颜色，改字数时一起更新。 */
export function replaceBeaconLine(bp, oldLine, newLine) {
  if (oldLine === newLine) return;
  const b = bp.buildings.find((x) => x.itemId === BEACON_ID);
  const a = b?.parameters?._defaultParams;
  if (!a || a.length !== 2048) return;
  const { comment } = beaconText(b.content);
  const lines = comment.split('\n');
  const i = lines.indexOf(oldLine);
  if (i < 0 || i !== lines.lastIndexOf(oldLine) || a[47] !== comment.length) return;
  // 仅改自己出的单色说明，保留前三段、所有位置和有自定颜色的标记。
  if (a.subarray(48, 48 + a[47]).some(x => x !== -2)) return;
  lines[i] = newLine;
  const next = lines.join('\n').slice(0, MAX_COMMENT);
  b.content = [...b.content.split('\n', 3), escape(next)].join('\n');
  a.fill(0, 48, 48 + a[47]);
  a[47] = next.length;
  a.fill(-2, 48, 48 + next.length);
}

/**
 * 蓝图里被占着的格子（按建筑碰撞框，四边各放宽 0.3 格：信标本身 0.4 格见方，挨着别人的碰撞框也不行）。
 * 分拣器沿两头连线、带子和不认识的建筑按所在那格算；不分高低（高架带底下也不放）
 */
function footprint(b) {
  const p = b.localOffset[0];
  const body = BUILDING_BODY.get(b.itemId);
  if (!body) return null;
  const t = ((Math.round(b.yaw?.[0] ?? 0) % 360) + 360) % 360;
  const [sx, sy] = t === 90 ? [body.sy, -body.sx] : t === 180 ? [-body.sx, -body.sy] : t === 270 ? [-body.sy, body.sx] : [body.sx, body.sy];
  const [w, h] = t % 180 ? [body.h, body.w] : [body.w, body.h];
  return { x: p.x + sx, y: p.y + sy, w, h };
}

function occupied(buildings, ew) {
  const used = new Set();
  const put = (x, y) => used.add(`${x},${y}`);
  const box = (cx, cy, w, h) => {
    const E = 0.3;
    for (let gx = Math.ceil(cx - w / 2 - E); gx <= Math.floor(cx + w / 2 + E); gx++) for (let gy = Math.ceil(cy - h / 2 - E); gy <= Math.floor(cy + h / 2 + E); gy++) put(gx, gy);
  };
  for (const b of buildings) {
    const [p, q] = b.localOffset;
    // 分馏塔、喷涂机等没有简化占地。按窄格补上信标会碰到的建造盒。
    const solid = solidOf(b);
    if (solid) for (const c of solid.boxes) {
      if (c.z0 + solid.z >= 3) continue;
      box(p.x + (c.x0 + c.x1) / (2 * ew), p.y + (c.y0 + c.y1) / 2, (c.x1 - c.x0) / ew, c.y1 - c.y0);
    }
    const f = footprint(b);
    if (f) box(f.x, f.y, f.w, f.h);
    else if (b.itemId > 2010 && b.itemId < 2020) {
      for (let k = 0; k <= 8; k++) box(p.x + ((q.x - p.x) * k) / 8, p.y + ((q.y - p.y) * k) / 8, 0.4, 0.4);
    } else box(p.x, p.y, 1, 1);
  }
  return used;
}

/**
 * 投影高度（米）先照蓝图大小定：边长（面积开方）20 格约 12.5 m（游戏默认），每多 10 格高 3 m，最高 37.5。
 * 蓝图大，看全图时镜头拉得远，投影低了贴着厂房看不清
 */
const baseHeight = (w, h) => Math.min(37.5, Math.max(8, 6.5 + 0.3 * Math.sqrt(w * h)));

/**
 * 高建筑挡不挡投影（推断，镜头按 45° 往下看算）：投影圆盘边到建筑占地边的水平距离（米）不小于「建筑顶 − 投影高度」，
 * 从哪个方向看视线都从建筑头顶过去。返回还差几米（≤ 0 不挡），最差那座
 */
function blockedBy(tall, x, y, height) {
  let worst = -Infinity;
  for (const t of tall) {
    const dx = Math.max(0, Math.abs(x - t.x) - t.w / 2);
    const dy = Math.max(0, Math.abs(y - t.y) - t.h / 2);
    const gap = Math.hypot(dx, dy) * CELL_M - LOOK.radius;
    worst = Math.max(worst, t.top - height - gap);
  }
  return worst;
}

/**
 * 挑信标的格子：空格，先看供电够不够得着；near 'open'（有带的）再看周围 3×3 空不空（外框左下角外面两格也算），
 * 'belt'（无带）再看离传送带多近；然后看高建筑挡不挡投影；最后挑离左下角近的。一格空的都没有就放在左下角外面一格。
 * ports：不接站的图从哪几节带子接到图外（[{ x, y, dx, dy }]，朝外是哪一边），信标不能挡着玩家接带子。
 * 返回 { x, y, height }：挡着的把投影抬到挡不住（最高 37.5，星际站 34 m 也盖得过）
 */
function spotFor(buildings, near, ew, powerEw, inside, ports) {
  const xs = buildings.map((b) => b.localOffset[0].x);
  const ys = buildings.map((b) => b.localOffset[0].y);
  const x0 = Math.floor(Math.min(...xs));
  const x1 = Math.ceil(Math.max(...xs));
  const y0 = Math.floor(Math.min(...ys));
  const y1 = Math.ceil(Math.max(...ys));
  const base = baseHeight(x1 - x0 + 1, y1 - y0 + 1);
  const used = occupied(buildings, ew);
  const powers = buildings.filter((b) => REACH[b.itemId]).map((b) => ({ x: b.localOffset[0].x, y: b.localOffset[0].y, r: REACH[b.itemId] }));
  const powered = (x, y) => powers.some((p) => ((p.x - x) * powerEw) ** 2 + (p.y - y) ** 2 <= p.r * p.r);
  const tall = buildings
    .filter((b) => TALL[b.itemId] && TALL[b.itemId].top > base)
    .map((b) => ({ top: TALL[b.itemId].top, ...(footprint(b) ?? { x: b.localOffset[0].x, y: b.localOffset[0].y, w: TALL[b.itemId].w ?? 1, h: TALL[b.itemId].w ?? 1 }) }));
  const free = (x, y) => !used.has(`${x},${y}`);
  const freeAround = (x, y) => [-1, 0, 1].reduce((n, dx) => n + [-1, 0, 1].filter((dy) => (dx || dy) && free(x + dx, y + dy)).length, 0);
  const open = (x, y) => freeAround(x, y) === 8;
  const belts = near === 'belt' ? buildings.filter((b) => isBelt(b.itemId)).map((b) => b.localOffset[0]) : [];
  const beltDist = (x, y) => Math.min(...belts.map((o) => Math.hypot(o.x - x, o.y - y)));
  // 有带的四周常是一圈传送带：左下角外面两格也算（蓝图外框往外长一点；游戏不管建筑在不在蓝图区域里，无带蓝图的区域只写 1×1）
  // 炮、太阳能板这些排得密、自己又宽的，两格还在别人身上，再往外找
  const reach = near === 'open' && !inside ? [2, 4, 6] : [0];
  let best = null;
  // 口在最外沿的（离图外最近的就是它），信标不能和它一样靠外；不在最外沿的，只让开正前方三格宽
  const outer = ports.map((p) => buildings.every((b) => (b.localOffset[0].x - p.x) * p.dx + (b.localOffset[0].y - p.y) * p.dy < 0.5));
  const inWay = (x, y) => (p, i) => {
    const ahead = (x - p.x) * p.dx + (y - p.y) * p.dy;
    return ahead >= 0 && (outer[i] || Math.abs((x - p.x) * p.dy) + Math.abs((y - p.y) * p.dx) <= 1);
  };
  const look = (out, over = 0) => {
    for (let y = y0 - out; y <= y1 + over; y++)
      for (let x = x0 - out; x <= x1 + over; x++) {
        if (!free(x, y) || (inside && powers.length && !powered(x, y)) || ports.some(inWay(x, y))) continue;
        // 四周 8 格空几格：全空的最先；不全空的每少一格算离左下角远 3 格
        const around = near === 'belt' && belts.length ? Math.round(beltDist(x, y) * 10) * 1e3 : near === 'open' ? (open(x, y) ? 0 : 1e5 + 3 * (8 - freeAround(x, y))) : 0;
        // 挡着的：有带的排在四周全空的后面，无带的约等于离传送带远 5 格；差得越多越往后
        const lack = blockedBy(tall, x, y, base);
        const key = (powers.length && !powered(x, y) ? 1e7 : 0) + around + (lack > 0 ? 5e4 + Math.ceil(lack) * 100 : 0) + Math.abs(x - x0) + Math.abs(y - y0);
        if (!best || key < best.key) best = { x, y, key, lack };
      }
    return best;
  };
  reach.some((out) => look(out));
  // 口占着左边和下边，或者那边够不着电：再看上边、右边外面
  if (ports.length && !(best?.key < 1e7)) [2, 4].some((out) => look(out, out)?.key < 1e7);
  if (!best && (inside || ports.length)) return null;
  const at = best ?? { x: x0 - 1, y: y0, lack: blockedBy(tall, x0 - 1, y0, base) };
  return { x: at.x, y: at.y, height: Math.min(37.5, Math.ceil((base + Math.max(0, at.lack)) * 2) / 2) };
}

/**
 * 往蓝图对象里加一座全息信标（原地改 bp，返回加的那座）；名称一行，说明多行，icon 是标识图标的物品编号（0 不设）。蓝图里已经有信标的不再加。
 * near：'open' 找四周空的格子（有带的），'belt' 找传送带附近（无带的）
 */
export function addBeaconTo(bp, words, { near = 'open', digitalSignalId = 0, areaIndex = 0, ew = 1, powerEw = 1, inside = false, ports = [] } = {}) {
  if (!bp.buildings.length || bp.buildings.some((b) => b.itemId === BEACON_ID)) return null;
  // 跨线时两个区域的坐标各自从零起算，只用本区的空位和供电。
  const buildings = bp.areas?.length > 1 ? bp.buildings.filter((b) => b.areaIndex === areaIndex) : bp.buildings;
  if (!buildings.length) return null;
  const at = spotFor(buildings, near, ew, powerEw, inside, ports);
  if (!at) return null;
  const b = beaconAt(at, words, { index: bp.buildings.length, areaIndex, digitalSignalId });
  bp.buildings.push(b);
  return b;
}

/** 摆在 (x, y) 的一座信标（蓝图里一座建筑的写法）；height 投影多高、radius 多大（米） */
export function beaconAt({ x, y, height, radius = LOOK.radius }, words, { index = 0, areaIndex = 0, digitalSignalId = 0 } = {}) {
  const parameters = new Int32Array(2048);
  parameters[0] = LOOK.color;
  parameters[1] = Math.round(height * 100);
  parameters[2] = Math.round(radius * 100);
  parameters[3] = LOOK.visibility;
  parameters[4] = LOOK.detail;
  parameters[6] = digitalSignalId;
  const b = {
    index,
    areaIndex,
    localOffset: [{ x, y, z: 0 }, { x, y, z: 0 }],
    yaw: [0, 0],
    tilt: 0,
    tilt2: 0,
    pitch: 0,
    pitch2: 0,
    itemId: BEACON_ID,
    modelIndex: BEACON_MODEL,
    outputObjIdx: -1,
    inputObjIdx: -1,
    outputToSlot: 0,
    inputFromSlot: 0,
    outputFromSlot: 0,
    inputToSlot: 0,
    outputOffset: 0,
    inputOffset: 0,
    recipeId: 0,
    filterId: 0,
    parameters: { _defaultParams: parameters },
  };
  writeBeacon(b, words);
  return b;
}

/** 选好位置才知道投影耗电，最后再填建筑清单和用电。 */
export function writeBeacon(b, { name = '', comment = '', icon = 0 }) {
  const text = String(comment).slice(0, MAX_COMMENT);
  const p = b.parameters._defaultParams;
  p[5] = icon;
  p[47] = text.length;
  p.fill(-2, 48, 48 + text.length);
  b.content = ['', '', escape(name), escape(text)].join('\n');
}

/** 同 addBeaconTo，进出都是蓝图字符串 */
export function addBeacon(str, text, opt) {
  const bp = fromStr(str.trim());
  return addBeaconTo(bp, text, opt) ? toStr(bp) : str;
}
