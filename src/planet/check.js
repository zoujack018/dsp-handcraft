// 整颗星那一张的独立检查：只看拼好的蓝图。照游戏贴图的算法自己走一遍（区对不对得齐、放不放得下），得出每座建筑真的在几度，
// 再查撞不撞、站距、电线杆间距、连接、电网。拼图那一步（join.js）算的坐标这里一概不用，只有「哪座是哪一份的」（tags）是它给的。
//
// 建筑和建筑、建筑和带子整颗星两两都查，各图自己查过的也再查一遍：同一张图贴在不同的行，东西向的格宽不一样，原来不撞的可能撞
// （12/27 量过：131 行的赤道图往北挪到顶，有一对制造台、熔炉撞上）；11 万座只要 1 秒。带子和带子、分拣器和分拣器只查跨图、跨区、绕一圈碰头的，
// 一张图里头的有它们自己的规矩（分流器边上的带子能挨到 0.36 米，分拣器贴下去会跟着槽位挪），各图自己的检查管。
//
// 贴图的算法照 BlueprintUtils.cs（0.10.35 build 29659）的意思自己写：RecalculateCursorPos、SnapTropic、SnapLongitude、
// GenerateAreaGratBoxByBPData、RefreshBuildPreview。游戏全用单精度，这里也用（Math.fround），容差才是真的。
// 碰撞是三维有向盒相交（gamedata.js 的 boxGap，game-rules 第 35 条）、带子的球对盒，都在球面上的真实位置查，没有「压窄几成」的近似。
import { BELT_BALL, BELT_LINK_M, CELL_M, GAME_BOXES, LEVEL_M, POLE_M, STATION_M, STATION_PLS_M, boxGap } from '../gamedata.js';
import { beltsNear, latName } from '../emit/latitude.js';
import { BOXES, SORTER_HW, SORTER_TRIM } from '../launch/check.js';
import { GRID_KINDS } from '../launch/grid.js';
import { GENS, TURRETS } from '../launch/specs.js';
import { POWER } from '../rules/power.js';
import { ITEM_NAMES } from '../vendor/codec/items.js';
import { bandAt } from '../emit/lat-bands.js';

export const isBelt = (id) => id >= 2001 && id <= 2003;
export const isSorter = (id) => id >= 2011 && id <= 2014;
const isStation = (id) => id === 2103 || id === 2104;
const BASE_R = 200.2; // 建筑底座离星球中心几米（game-rules 第 9、41 条）
export const nameOf = (id) => {
  const n = latName(id);
  return n.startsWith('建筑 ') ? ITEM_NAMES.get(id) ?? n : n;
};

// ---------- 贴图 ----------
const f = Math.fround;
const PI2 = f(Math.PI * 2), HALF = f(Math.PI / 2), PI = f(Math.PI);
const LAT = f(PI2 / 1000);
const POLE_LIMIT = 1.5712963; // 起点、终点的纬度过了这个数算伸出极点（游戏里的常数）
const round0 = (x) => (x > 0 ? Math.trunc(x + 0.5) : Math.trunc(x - 0.5));
const rowIn = (lat) => round0(f(lat / LAT));
/** 第 row 行一圈几段（一段 5 格）。赤道第 0 行、第 ±1 行是同一段：游戏先取绝对值再减 1 */
const segments = (row) => bandAt(row).cells / 5;
const lngStep = (lat) => f(PI2 / (segments(rowIn(lat)) * 5));
const wrap = (x) => f(x - PI2 * Math.floor((x + PI) / PI2)); // 折回 −π~π
/** 方向向量走一个来回：游戏的光标存成三维坐标，经纬度每次都从坐标反算，误差从这里来 */
function through(lng, lat) {
  const y = f(Math.sin(lat)), c = f(Math.cos(lat)), x = f(c * f(Math.sin(lng))), z = f(c * -f(Math.cos(lng)));
  return { lat: y > 0.9999999 ? HALF : y < -0.9999999 ? -HALF : f(Math.asin(y)), lng: x * x + z * z < 5e-7 ? 0 : f(Math.atan2(x, -z)) };
}
/** 吸到地上的格子（PlanetGrid.SnapTo） */
function snapped({ lng, lat }) {
  const row = round0(lat / LAT), cells = segments(row) * 5;
  return through(f((round0((lng / PI2) * cells) / cells) * PI2), f(row * LAT));
}
/** 一个区从 (lng, lat) 摆开占的框 { x, y, z, w }（西、南、东、北，弧度）。turned 是转了 180°：从这个角往西、往南摆 */
function frame(a, turned, lng, lat, step) {
  const x = f(lng + f((a.size.x - 1) * step) * (turned ? -1 : 1)), y = f(lat + f((a.size.y - 1) * LAT) * (turned ? -1 : 1));
  return turned ? { x, y, z: lng, w: lat } : { x: lng, y: lat, z: x, w: y };
}
/** 从主区往外一个个算：顺序是主区南边挨着的往南、再主区北边挨着的往北（父区要先算好，不然拿到的是空的） */
function* outward(bp) {
  const m = bp.primaryAreaIdx;
  for (let j = 0; j < bp.areas.length; j++) if (j !== m) yield j < m ? m - j - 1 : j;
}
const clampLat = (y) => (Math.abs(y) > HALF ? HALF * Math.sign(y) : y);
/** 子区的起点（经度、纬度），从父区的框推 */
function childStart(bp, frames, i, turned) {
  const a = bp.areas[i], p = frames[a.parentIndex], sign = turned ? -1 : 1;
  if (!p) return null;
  const px = turned ? p.z : p.x, py = turned ? p.w : p.y;
  const lat = f(py + f(a.anchorLocalOffset.y * LAT) * sign), step = lngStep(lat);
  return { lat, step, py, lng: f(f(px + f(a.tropicAnchor * lngStep(py)) * sign) - f(a.anchorLocalOffset.x * step) * sign) };
}

/** 光标已经定在哪（主区的起点）→ 每个区的框，和四种报错条件 [跨了纬度带, 放不下, 没对上格, 格数比例不对]，全是 0 才贴得下 */
function boxesOf(bp, turned, at) {
  const frames = [], bad = [];
  const put = (i, start, step) => {
    const a = bp.areas[i], b = frame(a, turned, start.lng, start.lat, step), c = [0, 0, 0, 0];
    for (const y of [b.y, b.w]) if (Math.abs(y) > POLE_LIMIT) c[1]++;
    b.y = clampLat(b.y);
    b.w = clampLat(b.w);
    if (f((a.size.x - 1) * step) > f(f(PI2 - step) + 1e-5)) {
      b.z = f(b.x + PI2 - step);
      c[1]++;
    }
    for (let r = rowIn(b.y); r < rowIn(b.w); r++) if (segments(r) !== segments(r + 1)) { c[0]++; break; }
    b.z = wrap(b.z);
    frames[i] = b;
    bad[i] = c;
    return c;
  };
  put(bp.primaryAreaIdx, at, lngStep(at.lat));
  for (const i of outward(bp)) {
    const s = childStart(bp, frames, i, turned);
    if (!s) {
      bad[i] = [0, 0, 1, 1];
      continue;
    }
    const c = put(i, s, s.step), n = f(frames[i].x / s.step), a = bp.areas[i];
    if (Math.abs(Math.round(n) - n) > 0.01) c[2]++;
    if (Math.abs(bp.areas[a.parentIndex].areaSegments / a.areaSegments - segments(rowIn(s.py)) / segments(rowIn(frames[i].y))) > 1e-4) c[3]++;
  }
  return { frames, bad };
}
/** 往两边找到所有子区都落在格上的经度，找不到回 0（游戏照样往下走，后面报没对上） */
function alignLng(bp, turned, at) {
  for (let i = 0; i < 160; i++) {
    const k = i % 2 ? -(i >> 1) - 1 : i >> 1, step = lngStep(at.lat), frames = [];
    const pr = bp.areas[bp.primaryAreaIdx], b = frame(pr, turned, f(at.lng + k * step), clampLat(at.lat), step);
    frames[bp.primaryAreaIdx] = { ...b, z: wrap(b.z) };
    let ok = true;
    for (const j of outward(bp)) {
      const s = childStart(bp, frames, j, turned);
      if (!s) return 0;
      const c = frame(bp.areas[j], turned, s.lng, clampLat(s.lat), s.step), n = f(c.x / s.step);
      frames[j] = { ...c, z: wrap(c.z) };
      if (Math.abs(Math.round(n) - n) > 0.02) { ok = false; break; }
    }
    if (ok) return k;
  }
  return 0;
}
/**
 * 光标指着纬度 lat、经度 lng（度）贴下去：{ ok, hit 有没有自动吸到分割线上, frames 每个区的框（弧度）, bad 每个区的四种条件 }。
 * yaw 只能是 0 或 180（几个区的图游戏只让转 180°）；anchor 是切换键换的三种抓法（抓中间、抓一角、抓另一角）
 */
export function pasteAt(bp, { lat = 0, lng = 0, yaw = 0, anchor = 0 } = {}) {
  const turned = yaw === 180, sign = turned ? -1 : 1, A = bp.areas, main = A[bp.primaryAreaIdx], many = A.length > 1;
  let at = snapped(through(f((lng * Math.PI) / 180), f((lat * Math.PI) / 180)));
  // 光标在图里的哪一格 → 起点
  const t = A[bp.cursorTargetArea], { x: ox, y: oy } = bp.cursorOffset;
  const ex = ox * 2 === t.size.x ? 1 : 0, ey = oy * 2 === t.size.y ? 1 : 0;
  const [dx, dy] = many ? [[0, ox - ex, ox * 2 - ex][anchor], oy - ey] : [0, 0];
  const lat0 = f(at.lat - f(dy * LAT) * sign);
  at = snapped(through(f(at.lng - f(dx * lngStep(lat0)) * sign), lat0));
  let hit = !many;
  if (many) {
    // 主区北边那条界要正好压在真的分割线上：在 ± 半张图高里找一处两边的格数都对得上的
    const last = bp.primaryAreaIdx === A.length - 1, side = A[bp.primaryAreaIdx + (last ? -1 : 1)];
    const row = rowIn(at.lat), edge = last ? row - main.size.y * sign : row + main.size.y * sign;
    const reach = Math.max(Math.trunc(A.reduce((n, a) => n + a.size.y, 0) / 2), 6);
    for (let j = -reach; j <= reach && !hit; j++) {
      const r = (last ? row : edge) + j, far = segments(r), near = segments(row > edge ? r + 1 : r - 1);
      if (far === near) continue;
      const fits = A.length === 2 && side.areaSegments > 4 ? Math.abs(main.areaSegments / side.areaSegments - near / far) <= 1e-4 : main.areaSegments === near && side.areaSegments === far;
      if (!fits) continue;
      hit = true;
      const y = f(at.lat + (last ? j + sign : j) * LAT), step = lngStep(y);
      const x = f(Math.round(f(at.lng / step)) * step);
      at = snapped(through(f(x + alignLng(bp, turned, through(x, y)) * f(PI2 / (near * 5))), y));
    }
  }
  const r = boxesOf(bp, turned, at);
  return { ...r, turned, hit, ok: r.bad.every((c) => c.every((n) => !n)) };
}
/** 贴好以后一座建筑（第 end 头）的经纬度（弧度） */
export function spotOf(paste, b, end = 0) {
  const c = paste.frames[b.areaIndex], o = b.localOffset[end], sign = paste.turned ? -1 : 1;
  const x = paste.turned ? c.z : c.x, y = paste.turned ? c.w : c.y;
  return { lng: x + o.x * lngStep(y) * sign, lat: clampLat(y + o.y * LAT * sign) };
}

const BAD = ['跨了纬度带', '放不下（伸出极点，或者比一圈还宽）', '没落在格上', '和旁边那区的格数比例不对'];
/** 光标在哪都要贴得下：几个纬度、经度、转没转、三种抓法各走一遍，每一遍每个区都要落在同样的行、同样错开几格 */
function pasteErrors(bp, errors) {
  const half = Math.trunc(bp.areas.reduce((n, a) => n + a.size.y, 0) / 2) * 0.36;
  const lats = bp.areas.length > 1 ? [0, 0.4, -7, 23, 41, -half * 0.95, half * 0.95] : [0];
  let first = null, tried = 0;
  for (const yaw of bp.areas.length > 1 ? [0, 180] : [0])
    for (const lat of lats)
      for (const [lng, anchor] of [[0, 0], [7.3, 1], [-123.4, 2], [179.9, 0]]) {
        const p = pasteAt(bp, { lat, lng, yaw, anchor });
        tried++;
        const where = `光标在纬度 ${+lat.toFixed(1)}°、经度 ${lng}°${yaw ? '、转 180°' : ''}`;
        if (!p.ok) {
          const i = p.bad.findIndex((c) => c.some((n) => n));
          errors.push(`贴不下：${where}时第 ${i + 1} 区${BAD[p.bad[i].findIndex((n) => n)]}`);
          return first && { ...first, tried };
        }
        first ??= p;
        // 转了 180° 南北倒过来：框的北边对原来的南边
        const main = bp.primaryAreaIdx, turn = (c) => (yaw ? wrap(p.frames[main].z - c.z) : wrap(c.x - p.frames[main].x));
        for (let i = 0; i < p.frames.length; i++) {
          const a = p.frames[i], b = first.frames[i], row = yaw ? -rowIn(a.w) : rowIn(a.y);
          if (row !== rowIn(b.y) || Math.abs(wrap(turn(a) - (b.x - first.frames[main].x))) > 2e-5) {
            errors.push(`${where}贴下去，第 ${i + 1} 区和别的区错开了`);
            return { ...first, tried };
          }
        }
      }
  return { ...first, tried };
}

// ---------- 碰撞 ----------
const box = (x, y, hx, hy, z0, z1) => ({ x0: x - hx, x1: x + hx, y0: y - hy, y1: y + hy, z0, z1 });
/** 建造盒（x、y 格，z 米）：产线的建筑照 GAME_BOXES，阵列的发射器、发电的、炮塔照各阵列自己的检查用的那份 */
const SHAPES = new Map(GAME_BOXES);
const addShapes = (id, list) => SHAPES.has(Number(id)) || SHAPES.set(Number(id), list.map((b) => box(b.x, b.y, b.hx, b.hy, b.z0 * CELL_M, b.z1 * CELL_M)));
for (const [id, list] of Object.entries(BOXES)) addShapes(id, list);
for (const [id, t] of Object.entries(TURRETS)) if (t.boxes) addShapes(id, t.boxes);
for (const k of Object.values(GRID_KINDS)) addShapes(k.id, [{ x: 0, y: 0, hx: k.hx, hy: k.hy, z0: 0, z1: 3 }]);
addShapes(2203, [{ x: -0.2387, y: 0, hx: 1.1738, hy: 1.2932, z0: 0, z1: 10 }]); // 风力涡轮机（wind.js）
const PLAIN = [box(0, 0, 0.5, 0.5, 0, 2)]; // 没有数的建筑当 1 格

/** 电线杆：中心隔 3.5 m（两座都是蓄电器的不算）。link 连接长度（米）：game-rules 第 9、51、56 条，发电机自己也是电线杆 */
export const LINK = new Map([
  ...Object.values(POWER).map((s) => [s.itemId, s.link]), ...Object.values(GENS).map((g) => [g.id, g.link]),
  ...Object.values(GRID_KINDS).filter((k) => k.link).map((k) => [k.id, k.link]), [2203, 16.5], [2209, 15.5],
]);
const NOT_CLOSE = new Set([2206]);
/** 游戏另外规定两座中心最少隔几米的 */
function leastApart(a, b) {
  if (isStation(a) && isStation(b)) return a === 2104 || b === 2104 ? STATION_M : STATION_PLS_M;
  if (a === 2203 && b === 2203) return 10.5;
  if (LINK.has(a) && LINK.has(b) && !(NOT_CLOSE.has(a) && NOT_CLOSE.has(b))) return POLE_M; // 蓄电器自己不查别人，别的电线杆照样查它（代码，12/27 查出来的）
  if (a === 2311 && b === 2311) return 10.6;
  if ((a === 3010 && (b === 3004 || b === 3010)) || (a === 3004 && b === 3010)) return 10.5;
  return 0;
}
const SPACED = new Map([[2203, 10.5], [2311, 10.6], [3010, 10.5], [3004, 10.5]]);
const RIDES = new Set([2313, 2030]); // 骑在带子上的：喷涂机、流速监测器
/** 弹射器离高建筑最远管到这么多米（7.2 米加最大那种的半条对角线：发射井 9.42），见 Field.strict */
export const STRICT_FAR = 17;
const EPS = 1e-3; // 上下叠着的正好贴着不算撞（同 emit/latitude.js）
const TOUCH_M = 0.01; // 别的隔不到这么多米就算撞：算出来隔 0 的用户贴了是红的，隔 1.8 厘米的没说红（12/27，game-rules 第 111 条）
const reachOf = new Map();
/** 一种建筑离中心最远伸出几米（水平） */
function reach(id) {
  let r = reachOf.get(id);
  if (r == null) {
    if (isBelt(id)) r = BELT_BALL.r;
    else r = Math.max(...(SHAPES.get(id) ?? PLAIN).map((b) => Math.hypot(Math.max(-b.x0, b.x1), Math.max(-b.y0, b.y1)))) * CELL_M;
    reachOf.set(id, r);
  }
  return r;
}
const spanOf = new Map();
/** 建造盒外框的半条对角线（米）。游戏拿最后一个建造盒算，不知道是哪一个，按整个外框算只会多不会少 */
function halfSpan(id) {
  let r = spanOf.get(id);
  if (r == null) {
    const list = SHAPES.get(id) ?? PLAIN, wide = (lo, hi) => Math.max(...list.map((b) => b[hi])) - Math.min(...list.map((b) => b[lo]));
    spanOf.set(id, r = (Math.hypot(wide('x0', 'x1'), wide('y0', 'y1')) / 2) * CELL_M);
  }
  return r;
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** 球面上一点，离地 z 层 */
export const pointAt = (lat, lng, z = 0) => {
  const r = BASE_R + z * LEVEL_M, c = Math.cos(lat) * r;
  return [c * Math.cos(lng), c * Math.sin(lng), Math.sin(lat) * r];
};
/** 建造盒按朝向摆到球面上（gamedata.js 的 boxesAt 加上朝向；yaw 0 北、90 东） */
function placeBoxes(id, lat, lng, z, yaw) {
  const up = [Math.cos(lat) * Math.cos(lng), Math.cos(lat) * Math.sin(lng), Math.sin(lat)], e = [-Math.sin(lng), Math.cos(lng), 0];
  const n = [up[1] * e[2] - up[2] * e[1], up[2] * e[0] - up[0] * e[2], up[0] * e[1] - up[1] * e[0]];
  const t = (yaw * Math.PI) / 180, s = Math.sin(t), c = Math.cos(t);
  const X = e.map((v, i) => v * c - n[i] * s), Y = e.map((v, i) => v * s + n[i] * c);
  return (SHAPES.get(id) ?? PLAIN).map((b) => {
    const at = [((b.x0 + b.x1) / 2) * CELL_M, ((b.y0 + b.y1) / 2) * CELL_M, BASE_R + z * LEVEL_M + (b.z0 + b.z1) / 2];
    return { o: [0, 1, 2].map((i) => X[i] * at[0] + Y[i] * at[1] + up[i] * at[2]), axes: [X, Y, up], half: [((b.x1 - b.x0) / 2) * CELL_M, ((b.y1 - b.y0) / 2) * CELL_M, (b.z1 - b.z0) / 2] };
  });
}
/** 点到有向盒几米（在里头是 0） */
function outside(p, b) {
  const d = [p[0] - b.o[0], p[1] - b.o[1], p[2] - b.o[2]];
  let sum = 0;
  for (let i = 0; i < 3; i++) sum += Math.max(0, Math.abs(dot(d, b.axes[i])) - b.half[i]) ** 2;
  return Math.sqrt(sum);
}
/** 分拣器的盒子：工厂那头缩进 0.385 米，接带子那头反过来多伸 0.315 米（第 1 条） */
const armEnd = (onBelt) => (onBelt ? -0.315 : SORTER_TRIM * CELL_M);
/** 两段线段最近几米（分拣器对分拣器） */
function segmentGap([p, q], [r, s]) {
  const u = q.map((v, i) => v - p[i]), v = s.map((x, i) => x - r[i]), w = p.map((x, i) => x - r[i]);
  const a = dot(u, u), b = dot(u, v), c = dot(v, v), d = dot(u, w), e = dot(v, w), D = a * c - b * b;
  let s1 = D > 1e-9 ? Math.min(1, Math.max(0, (b * e - c * d) / D)) : 0;
  const t1 = c > 1e-9 ? Math.min(1, Math.max(0, (b * s1 + e) / c)) : 0;
  s1 = a > 1e-9 ? Math.min(1, Math.max(0, (b * t1 - d) / a)) : 0;
  return Math.hypot(...w.map((x, i) => x + s1 * u[i] - t1 * v[i]));
}

const CUBE = 8; // 分桶的边长（米）
const keyOf = (x, y, z) => ((x + 64) * 128 + (y + 64)) * 128 + (z + 64);
/**
 * 一堆摆在球面上的建筑，按 8 m 的方块分桶。put 放一座（返回第几个），clash(i, 谁) 找头一座和第 i 个撞的。
 * tag 相同的两座不查（各图自己查过的）
 */
export class Field {
  constructor() {
    Object.assign(this, { id: [], ref: [], tag: [], lat: [], lng: [], z: [], yaw: [], foot: [], end: [], shape: [], cubes: new Map(), widest: 0 });
  }
  /** ends 是分拣器的 [取料那头的点, 送料那头的点, 取料那头是不是带子, 送料那头是不是]；ref 是这座在蓝图里的编号 */
  put(id, ref, tag, lat, lng, z = 0, yaw = 0, ends = null) {
    const i = this.id.length;
    this.id.push(id);
    this.ref.push(ref);
    this.tag.push(tag);
    this.lat.push(lat);
    this.lng.push(lng);
    this.z.push(z);
    this.yaw.push(yaw);
    this.foot.push(pointAt(lat, lng));
    this.end.push(ends);
    this.shape.push(null);
    const k = this.cube(i), list = this.cubes.get(k);
    if (list) list.push(i);
    else this.cubes.set(k, [i]);
    if (!isBelt(id) && !isSorter(id)) this.widest = Math.max(this.widest, reach(id));
    return i;
  }
  pop() {
    const i = this.id.length - 1;
    this.cubes.get(this.cube(i)).pop();
    for (const k of ['id', 'ref', 'tag', 'lat', 'lng', 'z', 'yaw', 'foot', 'end', 'shape']) this[k].pop();
  }
  cube(i) {
    const p = this.foot[i];
    return keyOf(Math.floor(p[0] / CUBE), Math.floor(p[1] / CUBE), Math.floor(p[2] / CUBE));
  }
  boxes(i) {
    return (this.shape[i] ??= placeBoxes(this.id[i], this.lat[i], this.lng[i], this.z[i], this.yaw[i]));
  }
  at(i) {
    return pointAt(this.lat[i], this.lng[i], this.z[i]);
  }
  ball(i) {
    const r = BASE_R + this.z[i] * LEVEL_M + BELT_BALL.lift;
    return this.foot[i].map((v) => (v / BASE_R) * r);
  }
  /** 分拣器的盒子（当成一段线） */
  arm(i) {
    const [a, b, on, to] = this.end[i], l = dist(a, b) || 1;
    return [a.map((v, k) => v + ((b[k] - v) * armEnd(on)) / l), b.map((v, k) => v + ((a[k] - v) * armEnd(to)) / l)];
  }
  /** 离第 i 个 r 米以内的方块里的每一个 */
  *around(i, r) {
    const p = this.foot[i], lo = p.map((v) => Math.floor((v - r) / CUBE)), hi = p.map((v) => Math.floor((v + r) / CUBE));
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) yield* this.cubes.get(keyOf(x, y, z)) ?? [];
  }
  /** 第 i、j 两座撞不撞：撞了回说法，没撞回空。pad 多留几米（补的电线杆用） */
  meets(i, j, pad = 0) {
    const a = this.id[i], b = this.id[j];
    if (isBelt(a) || isBelt(b)) {
      if (isSorter(a) || isSorter(b)) return '';
      if (isBelt(a) && isBelt(b)) return dist(this.ball(i), this.ball(j)) < 2 * BELT_BALL.r - 0.01 + pad ? '叠在一起' : '';
      const [s, t] = isBelt(a) ? [j, i] : [i, j];
      if (dist(this.foot[s], this.foot[t]) > reach(this.id[s]) + BELT_BALL.r + pad + 0.1) return '';
      const p = this.ball(t);
      return this.boxes(s).some((x) => outside(p, x) < BELT_BALL.r - 0.01 + pad) ? '撞了' : '';
    }
    if (isSorter(a) || isSorter(b)) return isSorter(a) && isSorter(b) && segmentGap(this.arm(i), this.arm(j)) < 2 * SORTER_HW * CELL_M - 0.01 ? '撞了' : '';
    const d = dist(this.foot[i], this.foot[j]), least = leastApart(a, b);
    if (least && d < least + 0.2 && dist(this.at(i), this.at(j)) < least + (pad && 0.02)) return `离得不到 ${least} 米`;
    if (d > reach(a) + reach(b) + pad + 0.1) return '';
    const A = this.boxes(i), B = this.boxes(j);
    const room = pad || (this.lat[i] === this.lat[j] && this.lng[i] === this.lng[j] ? -EPS : TOUCH_M);
    return A.some((x) => B.some((y) => boxGap(x, y) < room)) ? '撞了' : '';
  }
  /**
   * 两座分两次贴会不会变红：先贴的已经在地上了，游戏管得比同一张图里严（BuildTool_BlueprintPaste.CheckBuildConditions，推断，game-rules 第 110 条）。
   * 分拣器碰到没接着的建筑、带子；弹射器和别的高建筑（中心隔 7.2 米加那座的半条对角线）；挨得很近的带子（已经建好的带子，碰撞盒顺着走向长到两节中间）；
   * 骑在带子上的要和带子一起贴。撞不撞、站距这些同一张图里也查的不在这里
   */
  strict(i, j) {
    if (isSorter(this.id[i]) || (isBelt(this.id[i]) && !isSorter(this.id[j]))) [i, j] = [j, i]; // 细的放后面，分拣器最后
    const a = this.id[i], b = this.id[j];
    if (isSorter(a)) return false; // 都是分拣器：同一张图里也一样查
    if (isSorter(b)) {
      const [p, q] = this.arm(j), n = Math.max(1, Math.ceil(dist(p, q) / 0.25)), wide = SORTER_HW * CELL_M + 0.05;
      if (dist(this.foot[i], this.foot[j]) > reach(a) + dist(p, q) + 1.5) return false;
      const near = isBelt(a) ? (x) => dist(x, this.ball(i)) < wide + BELT_BALL.r : (x) => this.boxes(i).some((k) => outside(x, k) < wide);
      return Array.from({ length: n + 1 }, (_, k) => p.map((v, m) => v + ((q[m] - v) * k) / n)).some(near);
    }
    const d = dist(this.at(i), this.at(j));
    if (isBelt(a)) return d < 0.75;
    if (RIDES.has(a) && isBelt(b)) return d < 1.5;
    if ((a === 2311) === (b === 2311)) return false;
    const [other, k] = a === 2311 ? [b, j] : [a, i];
    return !(isBelt(other) && this.z[k] * LEVEL_M < 3.5) && d < 7.2 + halfSpan(other) + 0.05;
  }
  /** 第 i 个最远要看几米以内。all：带子也要看得到它撞的建筑（不然由建筑那边来查） */
  look(i, all) {
    const id = this.id[i];
    if (isSorter(id)) return 10;
    if (isBelt(id)) return all ? this.widest + 0.5 : 1;
    return Math.max(reach(id) + this.widest + 0.2, SPACED.get(id) ?? 0);
  }
  /** 和第 i 个撞的，一个个给：[j, 说法]。from：只要编号比它大的（两两都查时不重复）；same：粗的和同一个 tag 的也查 */
  *hits(i, { from = -1, pad = 0, same = false } = {}) {
    const tag = this.tag[i], thin = isBelt(this.id[i]) || isSorter(this.id[i]);
    for (const j of this.around(i, this.look(i, from < 0))) {
      if (j === i || (this.tag[j] === tag && (thin || !same))) continue;
      const other = isBelt(this.id[j]) || isSorter(this.id[j]);
      // 细的和粗的由粗的那座去查（它看得远）；同类的只查一遍
      if (from >= 0 && (thin === other ? j < i : thin)) continue;
      const what = this.meets(i, j, pad);
      if (what) yield [j, what];
    }
  }
  /** 附近有别的 tag 的那些（别的都不用查）：先看每个方块里有没有混着，再往外看 far 米 */
  mixed(far) {
    const kinds = new Map();
    for (const [k, list] of this.cubes) if (list.length) kinds.set(k, list.every((i) => this.tag[i] === this.tag[list[0]]) ? this.tag[list[0]] : NaN);
    const n = Math.ceil(far / CUBE), out = [];
    for (const [k, list] of this.cubes) {
      const mine = kinds.get(k);
      let other = !list.length ? false : Number.isNaN(mine);
      for (let x = -n; x <= n && !other; x++) for (let y = -n; y <= n && !other; y++) for (let z = -n; z <= n && !other; z++) {
        const t = kinds.get(k + (x * 128 + y) * 128 + z);
        if (t !== undefined && t !== mine) other = true;
      }
      if (other) for (const i of list) out.push(i);
    }
    return out;
  }
}

const deg = (lat, lng) => `${lat < 0 ? '南' : '北'}纬 ${Math.abs((lat * 180) / Math.PI).toFixed(1)}°、经度 ${((lng * 180) / Math.PI).toFixed(1)}°`;
/** 贴好的图摆进 Field：每座按模拟贴图得的经纬度 */
export function fieldOf(bp, paste, tags = null) {
  const F = new Field();
  for (const b of bp.buildings) {
    const p = spotOf(paste, b), o = b.localOffset;
    let ends = null;
    if (isSorter(b.itemId)) {
      const q = spotOf(paste, b, 1);
      ends = [pointAt(p.lat, p.lng, o[0].z), pointAt(q.lat, q.lng, o[1].z), isBelt(bp.buildings[b.inputObjIdx]?.itemId), isBelt(bp.buildings[b.outputObjIdx]?.itemId)];
    }
    F.put(b.itemId, b.index, tags ? tags[b.index] : b.areaIndex * TAG, p.lat, p.lng, o[0].z, b.yaw[0] - (paste.turned ? 180 : 0), ends);
  }
  return F;
}

/** 撞没撞。label(i) 第 i 座是哪一块的 */
function clashErrors(bp, F, label, errors) {
  const B = bp.buildings;
  let near = null;
  /** 炮塔骑在弹药带上：离骑带线不到 0.3 米、沿线不超出 line 米的带子不算撞它（游戏的 AddonPass，同 launch/turret.js 的检查） */
  const onLine = (s, t) => {
    const north = (F.lat[t] - F.lat[s]) * BASE_R, east = Math.atan2(Math.sin(F.lng[t] - F.lng[s]), Math.cos(F.lng[t] - F.lng[s])) * BASE_R * Math.cos(F.lat[s]);
    const [along, off] = Math.round(B[s].yaw[0] / 90) % 2 ? [north, east] : [east, north];
    return Math.abs(off) < 0.3 && Math.abs(along) <= TURRETS[B[s].itemId].line;
  };
  const exempt = (s, t) => {
    // 骑在带子上的和自己那节、接着的带子前后 3 节以内不查（game-rules 第 42 条，同 emit/latitude.js）
    if (!isBelt(B[t].itemId)) return false;
    if (RIDES.has(B[s].itemId)) return true;
    if (TURRETS[B[s].itemId]?.line) return onLine(s, t);
    near ??= beltsNear(B, B.filter((b) => isBelt(b.itemId)));
    return near.get(s)?.has(t) ?? false;
  };
  const seen = new Map();
  let n = 0;
  const say = (i, j, what) => {
    n++;
    const [p, q] = [label(i), label(j)], who = p === q ? `${p}里两座${[...new Set([nameOf(F.id[i]), nameOf(F.id[j])])].join('、')}${what}` : `${p}的${nameOf(F.id[i])}和${q}的${nameOf(F.id[j])}${what}`;
    const key = who.replace(/第 \d+ 张/g, ''), had = seen.get(key); // 贴了好几张的，一样的毛病只写一行
    if (had) had.n++;
    else seen.set(key, { n: 1, text: `${who}：${F.ref[i]} 号和 ${F.ref[j]} 号，${deg(F.lat[i], F.lng[i])}` });
  };
  const thin = (id) => isBelt(id) || isSorter(id);
  const all = F.mixed(12).filter((i) => thin(F.id[i])); // 细的只有附近混着别的 tag 的才查
  F.id.forEach((id, i) => thin(id) || all.push(i));
  for (const i of all)
    for (const [j, what] of F.hits(i, { from: 0, same: true })) {
      if (isBelt(F.id[i]) && isBelt(F.id[j]) && (B[i].outputObjIdx === j || B[j].outputObjIdx === i || sameSplitter(B, i, j))) continue;
      if (exempt(i, j) || exempt(j, i)) continue;
      if (!isStation(F.id[i]) || !isStation(F.id[j]) || what === '撞了') say(i, j, what); // 站距在下面查
    }
  const st = []; // 物流站隔 29 米，比上面看的远
  F.id.forEach((id, i) => isStation(id) && st.push(i));
  for (let a = 0; a < st.length; a++) for (let b = a + 1; b < st.length; b++) {
    const least = leastApart(F.id[st[a]], F.id[st[b]]), d = dist(F.at(st[a]), F.at(st[b]));
    if (d < least) say(st[a], st[b], `离得不到 ${least} 米`);
  }
  for (const { n: k, text } of seen.values()) errors.push(k > 1 ? `${text}（这样的 ${k} 对）` : text);
  return n;
}

/** 两节带子接着同一台四向分流器的两个口：口离中心 0.2 格，本来就挨着（锅盖原图、用户 12/05 贴过的接收站阵列都这样） */
const SPLITTER = 2020;
function sameSplitter(B, i, j) {
  const of = (b) => [b.inputObjIdx, b.outputObjIdx].filter((k) => B[k]?.itemId === SPLITTER);
  const mine = of(B[i]);
  return mine.length > 0 && of(B[j]).some((k) => mine.includes(k));
}

// ---------- 连接、电网 ----------
/** 编号、连接：接的两座贴下去真的挨着、朝着对的方向，同一个口不接两样 */
function linkErrors(bp, F, errors, tags) {
  const B = bp.buildings, slots = new Set();
  let wrong = 0;
  const bad = (text) => ++wrong <= 5 && errors.push(text);
  for (let i = 0; i < B.length; i++) {
    const b = B[i], who = `${i} 号${nameOf(b.itemId)}`;
    if (b.index !== i) { bad(`编号乱了：第 ${i} 座写着 ${b.index}`); continue; }
    if (!(b.areaIndex >= 0 && b.areaIndex < bp.areas.length)) { bad(`${who}在第 ${b.areaIndex} 区，没有这个区`); continue; }
    for (const [k, end] of [['inputObjIdx', 0], ['outputObjIdx', 1]]) {
      const to = b[k];
      if (to < 0) continue;
      const o = B[to];
      if (!o || to === i) { bad(`${who}接着 ${to} 号，没有这一座`); continue; }
      if (tags && Math.floor(tags[i] / TAG) !== Math.floor(tags[to] / TAG)) bad(`${who}接到别的图上去了（${to} 号${nameOf(o.itemId)}）`);
      const p = isSorter(b.itemId) ? F.end[i][end] : F.at(i), d = dist(p, F.at(to));
      const most = isBelt(b.itemId) && isBelt(o.itemId) ? BELT_LINK_M : reach(o.itemId) + (isBelt(b.itemId) || isSorter(b.itemId) ? 2.6 : reach(b.itemId)) + Math.abs(b.localOffset[isSorter(b.itemId) ? end : 0].z - o.localOffset[0].z) * LEVEL_M;
      if (d > most + 1e-3) bad(`${who}和它接的 ${to} 号${nameOf(o.itemId)}隔了 ${d.toFixed(1)} 米`);
      // 带子、分拣器送进同一个口的只能有一样（带子接带子从三面进，也各占一个口）
      if (end === 1 && (isBelt(b.itemId) || (isSorter(b.itemId) && !isBelt(o.itemId)))) {
        const key = to * 256 + (b.outputToSlot & 127) + (isBelt(b.itemId) ? 0 : 128);
        if (slots.has(key) && isBelt(b.itemId)) bad(`${to} 号${nameOf(o.itemId)}的 ${b.outputToSlot} 号口接了两条带子`);
        slots.add(key);
      }
    }
    if (isSorter(b.itemId)) {
      // 朝向：分拣器朝着送料那头
      const lat = F.lat[i], lng = F.lng[i], t = (F.yaw[i] * Math.PI) / 180, [p, q] = F.end[i], d = q.map((v, k) => v - p[k]);
      const e = [-Math.sin(lng), Math.cos(lng), 0], n = [-Math.sin(lat) * Math.cos(lng), -Math.sin(lat) * Math.sin(lng), Math.cos(lat)];
      const x = dot(d, e), y = dot(d, n), l = Math.hypot(x, y);
      if (l > 0.5 && (x * Math.sin(t) + y * Math.cos(t)) / l < 0.7) bad(`${who}的朝向不对着它送料的那头`);
    }
  }
  if (wrong > 5) errors.push(`连接、编号还有 ${wrong - 5} 处不对`);
}
/** tags 的写法：第几份 × TAG + 第几区 × 2 + 西半边 0 / 东半边 1（join.js 的 tagOf） */
export const TAG = 64;

/** 电线杆连成几张网：[{ i, link, foot, net }]。两座投到地面（半径 200.2 的球面）隔得不超过两者里长的那个连接长度就连上（第 9、51 条） */
export function netsOf(F, only = () => true) {
  const nodes = [];
  F.id.forEach((id, i) => LINK.has(id) && only(i) && nodes.push({ i, link: LINK.get(id), foot: F.foot[i] }));
  const S = 27, cubes = new Map(), parent = nodes.map((_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const key = (p, x = 0, y = 0, z = 0) => keyOf(Math.floor(p[0] / S) + x, Math.floor(p[1] / S) + y, Math.floor(p[2] / S) + z);
  nodes.forEach((n, k) => (cubes.get(key(n.foot)) ?? cubes.set(key(n.foot), []).get(key(n.foot))).push(k));
  nodes.forEach((n, k) => {
    const r = Math.ceil(n.link / S);
    for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) for (let z = -r; z <= r; z++)
      for (const m of cubes.get(key(n.foot, x, y, z)) ?? []) if (m !== k && find(m) !== find(k) && dist(n.foot, nodes[m].foot) <= n.link) parent[find(m)] = find(k);
  });
  const ids = new Map();
  nodes.forEach((n, k) => {
    const root = find(k);
    if (!ids.has(root)) ids.set(root, ids.size);
    n.net = ids.get(root);
  });
  return { nodes, nets: ids.size };
}
/** 覆盖半径（米）：塔、配电站照游戏预制体的 10.5、26.5（界面上写的少 0.5，第 9 条），发电的第 51、56 条 */
const COVER = new Map([[POWER.tesla.itemId, POWER.tesla.cover + 0.5], [POWER.substation.itemId, POWER.substation.cover + 0.5], ...Object.values(GENS).map((g) => [g.id, g.cover]), [2209, 7], [2203, 7.7]]);
const NO_POWER = new Set([2020, 2101, 2102, 2106, 2208]); // 分流器、储物仓、储液罐、射线接收站不用电
/** 贴在真的那个纬度上，有没有够不着电的：东西向的格子在每条带的南沿最宽。只看自己带了电线杆的那几份。返回 [编号] */
function darkOf(F) {
  const S = 27, cubes = new Map(), wired = new Set(), of = (i) => Math.floor(F.tag[i] / TAG), at = (p) => p.map((v) => Math.floor(v / S));
  F.id.forEach((id, i) => {
    if (!COVER.has(id)) return;
    wired.add(of(i));
    const k = keyOf(...at(F.foot[i])), list = cubes.get(k);
    if (list) list.push(i);
    else cubes.set(k, [i]);
  });
  const lit = (i) => {
    const [x, y, z] = at(F.foot[i]);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++)
      if (cubes.get(keyOf(x + a, y + b, z + c))?.some((k) => dist(F.foot[i], F.foot[k]) <= COVER.get(F.id[k]))) return true;
    return false;
  };
  const dark = [];
  F.id.forEach((id, i) => !isBelt(id) && !LINK.has(id) && !NO_POWER.has(id) && wired.has(of(i)) && !lit(i) && dark.push(i));
  return dark;
}

/**
 * 查拼好的一张。tags（下标是编号，同一个数是同一份同一区）：带子和带子、分拣器和分拣器只查 tag 不一样的，不给就按区分。label(编号) 是这座在哪一块，写报错用。
 * 返回 { errors, clashes 撞了几对, nets 几张电网, dark 几座够不着电, tried 模拟贴了几次, paste 头一次贴的结果, field }
 */
export function checkPlanet(bp, { tags = null, label = (i) => `第 ${bp.buildings[i].areaIndex + 1} 区` } = {}) {
  const errors = [];
  const paste = pasteErrors(bp, errors);
  if (!paste) return { errors, clashes: 0, nets: 0, dark: 0, tried: 1, paste: null, field: null };
  // 写满一圈的区西边都该在同一条经线上：错开整格的游戏不报错，图就贴歪了
  const main = paste.frames[bp.primaryAreaIdx];
  bp.areas.forEach((a, i) => {
    if (a.size.x === a.areaSegments * 5 && main && Math.abs(wrap(paste.frames[i].x - main.x)) > 1e-4) errors.push(`第 ${i + 1} 区整个往东错开了 ${((wrap(paste.frames[i].x - main.x) * 180) / Math.PI).toFixed(2)}°`);
  });
  const field = fieldOf(bp, paste, tags);
  linkErrors(bp, field, errors, tags);
  const clashes = clashErrors(bp, field, label, errors);
  const dark = darkOf(field);
  if (dark.length) errors.push(`${dark.length} 座够不着电：${label(dark[0])}的 ${dark[0]} 号${nameOf(field.id[dark[0]])}，${deg(field.lat[dark[0]], field.lng[dark[0]])}`);
  return { errors, clashes, nets: netsOf(field).nets, dark: dark.length, tried: paste.tried, paste, field };
}
