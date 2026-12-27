// 无带流蓝图重新摆放：DSQ 的生成器（src/vendor/dsq）照原样出整张（分拣器、带子区、隔空连接都照它），这里把「机器连同贴着它的分拣器」
// 当一整块重新紧排，带子区（传送带、喷涂机）整块挪到外面，电力感应塔重新放。
// 贴蓝图时分拣器只和分拣器互撞，压在别的建筑上不算（游戏的 BuildTool_BlueprintPaste，game-rules 第 35 条），所以块与块之间只要
// 工厂碰撞框不重叠、分拣器不在同一列占同一格就行。分拣器、供电设施的判法照独立检查（src/emit/check.js）；
// 工厂的框取独立检查的框和游戏的建造盒里大的（GAME_FOOT）。
// 排法：同一种机器排成一行（中心对齐、靠左），一行排满或换了机器就另起一行，每行往下贴到不撞为止
import { latZone, widestEW, powerApart, powerCells, substationPad, STATION_CLEAR, STATION_EW } from '../gamedata.js';
import { latProbe } from '../emit/latitude.js';
import { yawOf, turnYaw as turn, colliderBox, boxesOverlap as overlap } from '../rules/geometry.js';
import { SIDES, turn as quarter, placeZone, offsetRange, partsFit } from './perimeter.js';
import { attachStations, linkSpray, STATION, SPAN, setStation } from './station.js';
import { padByYaw, POWER, powerReach } from '../rules/power.js';

const SORTERS = new Set([2011, 2012, 2013, 2014]);
const BELTS = new Set([2001, 2002, 2003]);
const COATER = 2313;
const TOWER = 2201;
const MACHINES = new Set([2302, 2315, 2319, 2303, 2304, 2305, 2318, 2309, 2317, 2308, 2310, 2901, 2902]);
const EPS = 1e-6;


/**
 * 游戏的建造盒比独立检查的框大出来的（朝北时相对建筑位置，格；out/colliders，game-rules 第 35 条）：
 * 原油精炼厂北边到 +2.63（检查的框到 +2.4，横着放时北边朝东，挨着的制造台按检查不撞、游戏里撞），化工厂东边到 +3.42
 */
const SMELTER_FOOT = { x0: -1.154, x1: 1.154, y0: -1.154, y1: 1.154 };
const ASSEMBLER_FOOT = { x0: -1.52, x1: 1.52, y0: -1.52, y1: 1.52 };
const LAB_FOOT = { x0: -2.228, x1: 2.228, y0: -2.228, y1: 2.228 };
const GAME_FOOT = {
  2308: { x0: -1.39, x1: 1.41, y0: -3.11, y1: 2.63 },
  2309: { x0: -3.19, x1: 3.43, y0: -1.28, y1: 2.23 },
  2317: { x0: -3.19, x1: 3.43, y0: -1.28, y1: 2.23 },
  // 下面这些游戏的建造盒比检查的框小，只拿来算排机器时东西向放宽（LAT_MIN）
  ...Object.fromEntries([2302, 2315, 2319].map((id) => [id, SMELTER_FOOT])),
  ...Object.fromEntries([2303, 2304, 2305, 2318].map((id) => [id, ASSEMBLER_FOOT])),
  ...Object.fromEntries([2901, 2902].map((id) => [id, LAB_FOOT])),
  2310: { x0: -4.655, x1: 3.541, y0: -2.4, y1: 2.311 },
};
const HIGH_LAT = new Set([2309, 2317, 2308]); // 高纬度间距展开时东西向两边各多让 1 格的（化工厂、量子化工厂、原油精炼厂，gamedata.js 的 GEOMETRY_HIGH_LATITUDE）
// 东西向的格子离开赤道会变窄（纬度带里最窄 0.829，到 75.6°），建筑大小不变：排机器时 HIGH_LAT 以外的工厂东西向按游戏的建造盒除以 LAT_MIN 占地，
// 两台东西挨着的贴到哪个纬度都不撞。HIGH_LAT 照旧由 wide 管（左栏的高纬度间距）
const LAT_MIN = 0.82;
/**
 * 排法的纬度设定（下面 wide 参数传的）：true / false 是老的「高纬度间距展开」开关；{ ew, pex } 是按「建设纬度」那一档排
 * （opt.lat，gamedata.js 的 latZone：东西向按那档最窄的格 ew，所有工厂的建造盒都按它放宽，不再另外展开化工厂、精炼厂；放供电照建造盒查；
 * 供电的覆盖、连接东西向按那档最宽的格 pex 判椭圆，gamedata.js 的 widestEW，图多高都够）
 */
const geoOf = (opt) => (opt.lat ? ((z) => ({ ew: z.ew, pex: widestEW(z, 1) }))(typeof opt.lat === 'object' ? opt.lat : latZone(opt.lat)) : !!opt.wide);
/**
 * 工厂的框：独立检查的框（check.js 的 box）和游戏的建造盒取大的；wide：高纬度间距展开（HIGH_LAT 东西向两边各宽 1 格）或 { ew }（geoOf）；
 * lat：游戏的建造盒东西向按 LAT_MIN（按纬度区排时按那档的 ew）放宽（排机器用；供电选址、外框照原来的框）。中心、宽高
 */
function bodyOf(b, wide = false, lat = false) {
  const yaw = yawOf(b);
  const p = b.localOffset[0];
  const c = colliderBox(b.itemId, yaw, p.x, p.y);
  let [x0, x1, y0, y1] = [c.x - c.w / 2, c.x + c.w / 2, c.y - c.h / 2, c.y + c.h / 2];
  const g = GAME_FOOT[b.itemId];
  if (g) {
    const [a, c] = [turn(yaw, [g.x0, g.y0]), turn(yaw, [g.x1, g.y1])];
    const k = !lat ? 1 : wide?.ew ? 1 / wide.ew : HIGH_LAT.has(b.itemId) ? 1 : 1 / LAT_MIN;
    x0 = Math.min(x0, p.x + Math.min(a[0], c[0]) * k);
    x1 = Math.max(x1, p.x + Math.max(a[0], c[0]) * k);
    y0 = Math.min(y0, p.y + Math.min(a[1], c[1]));
    y1 = Math.max(y1, p.y + Math.max(a[1], c[1]));
  }
  if (wide === true && HIGH_LAT.has(b.itemId)) [x0, x1] = [x0 - 1, x1 + 1];
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}
/** 整张的外框（按占地：工厂的框，物流站 7×7，喷涂机 3×1，卫星配电站 3×3，带子、分拣器、电力感应塔每个端点那一格） */
function footprint(B, wide = false) {
  const r = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  const grow = (x, y, hw, hh) => {
    r.x0 = Math.min(r.x0, x - hw);
    r.x1 = Math.max(r.x1, x + hw);
    r.y0 = Math.min(r.y0, y - hh);
    r.y1 = Math.max(r.y1, y + hh);
  };
  for (const b of B) {
    const p = b.localOffset[0];
    if (MACHINES.has(b.itemId)) {
      const f = bodyOf(b, wide);
      grow(f.x, f.y, f.w / 2, f.h / 2);
    } else if (b.itemId === STATION) grow(p.x, p.y, 3.5, 3.5);
    else if (b.itemId === COATER) grow(p.x, p.y, yawOf(b) % 180 ? 1.5 : 0.5, yawOf(b) % 180 ? 0.5 : 1.5);
    else if (b.itemId === POWER.substation.itemId) grow(p.x, p.y, 1.5, 1.5);
    else for (const q of b.localOffset) grow(q.x, q.y, 0.5, 0.5);
  }
  return r;
}
/**
 * 只算大小不排（给 index.js 估一张要分几份）：机器各块（连贴着的分拣器）的面积和 total、最宽 widest、最高 tallest 的一块，
 * 带子区（接了站连站）的宽 zw、高 zh（不接站时按能折到的最矮那种）。接站、折带子照 repack 一样做，不排机器、不放供电
 */
export function repackShape(buildings, opt = {}) {
  setStation(opt.station?.type);
  return repackOnce(buildings, { ...opt, shapeOnly: true });
}
/** 整张的外框（同 footprint：工厂按框，物流站 7×7，别的按端点那一格），给 index.js 写区域大小 */
export const outline = (B) => footprint(B);
/**
 * 外框 f 写成蓝图区域占几格（index.js 的 sizeArea）：x0、y0 外框最左、最下那格，w、h 从第 0 格（跑到 0 以下的从那格）数到最远那格
 */
export function cellSize(f) {
  const E = 1e-6;
  const [x0, x1] = [Math.floor(f.x0 + 0.5 + E), Math.ceil(f.x1 - 0.5 - E)];
  const [y0, y1] = [Math.floor(f.y0 + 0.5 + E), Math.ceil(f.y1 - 0.5 - E)];
  return { x0, y0, w: x1 + Math.max(0, -x0) + 1, h: y1 + Math.max(0, -y0) + 1 };
}
/**
 * 分拣器占的一段（同独立检查）：同向的横向差不到 0.5、又接到同一格或交叉就算撞；一横一竖的，一根接带子那头（free：不接在机器上的那头）
 * 离另一根（中线，含两头）不到 0.5 格就算撞
 */
function spanOf(s, B) {
  const [p0, p1] = s.localOffset;
  const v = Math.abs(p1.x - p0.x) <= 0.01;
  const free = [[p0, B[s.inputObjIdx]], [p1, B[s.outputObjIdx]]].filter(([, o]) => !(o && MACHINES.has(o.itemId))).map(([q]) => ({ x: q.x, y: q.y }));
  return v ? { v, across: p0.x, lo: Math.min(p0.y, p1.y), hi: Math.max(p0.y, p1.y), free } : { v, across: p0.y, lo: Math.min(p0.x, p1.x), hi: Math.max(p0.x, p1.x), free };
}
/** 一段挪了 (tx, ty) 以后占的条和桶。保留原始自由端，只在一横一竖的精查里平移端点。 */
function spanRect(s, tx, ty) {
  const W = 0.25 - 1e-6;
  const [a, lo, hi] = [s.across + (s.v ? tx : ty), s.lo + (s.v ? ty : tx), s.hi + (s.v ? ty : tx)];
  const x0 = s.v ? a - W : lo, x1 = s.v ? a + W : hi;
  const y0 = s.v ? lo : a - W, y1 = s.v ? hi : a + W;
  // 同一根分拣器的桶边界也只在平移时计算一次。
  return {
    x0, x1, y0, y1, v: s.v,
    left: Math.floor(x0 - 0.5), right: Math.floor(x1 + 0.5),
    bottom: Math.floor(y0 - 0.5), top: Math.floor(y1 + 0.5),
    free: s.free, tx, ty,
  };
}
/** 点到一根分拣器中线（一段）的距离不到 0.5 格 */
const nearSpan = (q, from, r) => {
  const x = q.x + from.tx, y = q.y + from.ty;
  const cx = r.v ? (r.x0 + r.x1) / 2 : Math.min(Math.max(x, r.x0), r.x1);
  const cy = r.v ? Math.min(Math.max(y, r.y0), r.y1) : (r.y0 + r.y1) / 2;
  return Math.hypot(x - cx, y - cy) < 0.5;
};
const spansClash = (a, b) => (a.v === b.v ? a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1 : a.free.some((q) => nearSpan(q, a, b)) || b.free.some((q) => nearSpan(q, b, a)));

/** 一块（机器、叠在上面的研究站、贴着它的分拣器）的外框，相对蓝图原点 */
function frameOf(u) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const b of u.bodies) {
    x0 = Math.min(x0, b.x - b.w / 2);
    x1 = Math.max(x1, b.x + b.w / 2);
    y0 = Math.min(y0, b.y - b.h / 2);
    y1 = Math.max(y1, b.y + b.h / 2);
  }
  let arm0 = Infinity, arm1 = -Infinity;
  for (const s of u.spans) {
    const [ax0, ax1, ay0, ay1] = s.v ? [s.across - 0.25, s.across + 0.25, s.lo - 0.5, s.hi + 0.5] : [s.lo - 0.5, s.hi + 0.5, s.across - 0.25, s.across + 0.25];
    arm0 = Math.min(arm0, ax0);
    arm1 = Math.max(arm1, ax1);
    x0 = Math.min(x0, ax0);
    x1 = Math.max(x1, ax1);
    y0 = Math.min(y0, ay0);
    y1 = Math.max(y1, ay1);
  }
  // 外框仍用来排版。斜臂按横向段处理时，自由端可能伸出外框，筛邻居还得包括实际端点。
  let low = y0, high = y1;
  for (const s of u.spans) for (const q of s.free) {
    low = Math.min(low, q.y);
    high = Math.max(high, q.y);
  }
  return { x0, x1, y0, y1, low, high, arm0, arm1 };
}

// 试排反复查同一格。常见桶坐标用整数作键，越界照旧用字符串，避免大图或负坐标串桶。
const bucketKey = (x, y) => (x >= -16384 && x < 16384 && y >= -16384 && y < 16384 ? x * 32768 + y : `${x},${y}`);

const stubOf = (s, tx, ty) => (s.v ? { x: s.across + tx, y: (s.lo + s.hi) / 2 + ty, w: 0.42, h: s.hi - s.lo } : { x: (s.lo + s.hi) / 2 + tx, y: s.across + ty, w: s.hi - s.lo, h: 0.42 });

// 一块只生成一份碰撞形状，和不同邻居比时共用。常见的机身相撞不必算分拣器。
function placed(u, tx, ty, spans = null, block = null) {
  const bodies = u.bodies.map((b) => ({ x: b.x + tx, y: b.y + ty, w: b.w, h: b.h, solid: b.solid }));
  const left = block?.left ?? lowEdge(u.frame.x0, tx);
  const end = block?.end ?? highEdge(u.frame.x1, tx);
  // left、end 是它自己的横向范围。right 是行内到这里为止所有块的最右格。
  return { u, tx, ty, bodies, solid: bodies.some((b) => b.solid), spans, left, end, right: 0, top: 0, seen: 0 };
}
// 和原来逐个登记分拣器的桶相同，横、纵各扩半格，两轴都有共同的整数格才比较端点。
const shareBuckets = (a, b) => a.left <= b.right && b.left <= a.right && a.bottom <= b.top && b.bottom <= a.top;
// 当前高度两机身已经相撞。用原坐标、原运算顺序复核最后一个准备略过的高度。
// 同一机身的中心随整行升高只会上移，两头都撞就能确定中间也撞。分拣器仍逐格检查。
function bodyStep(u, b, r, o, p, trial) {
  const n = Math.ceil(o.y - r.y + (o.h + r.h) / 2) - 1;
  if (n < 1 || !Number.isSafeInteger(trial.by + n + 1)) return;
  const ty = trial.rowY + (trial.by + n);
  // 未留余量的外框下沿单调上升，且不低于粗筛用的下沿。
  if (u.frame.y0 + ty > p.top) return;
  if (overlap({ x: r.x, y: b.y + ty, w: b.w, h: b.h }, o)) trial.step = n + 1;
}
function blocksClash(u, tx, ty, p, overBody, trial) {
  for (const b of u.bodies) {
    const r = { x: b.x + tx, y: b.y + ty, w: b.w, h: b.h };
    for (const o of p.bodies) if (overlap(r, o)) {
      if (trial.step === 1) bodyStep(u, b, r, o, p, trial);
      return true;
    }
    if (!overBody || b.solid) for (const s of p.u.spans) if (overlap(r, stubOf(s, p.tx, p.ty))) return true;
  }
  if (!overBody || p.solid)
    for (const s of u.spans) {
      const r = stubOf(s, tx, ty);
      for (const o of p.bodies) if ((!overBody || o.solid) && overlap(r, o)) return true;
    }
  if (u.spans.length && p.u.spans.length) {
    p.spans ??= p.u.spans.map((s) => spanRect(s, p.tx, p.ty));
    const spans = (trial.spans ??= []);
    for (let i = 0; i < u.spans.length; i++) {
      const r = (spans[i] ??= spanRect(u.spans[i], tx, ty));
      for (const o of p.spans) if (shareBuckets(r, o) && spansClash(r, o)) return true;
    }
  }
  return false;
}

// 行内仍按原来的整数格找邻居。整行试高度时用连续边界：frame 沿分拣器方向已各伸出半格，
// 足以覆盖横竖相交时对方端点的判距。平移大坐标多留舍入余量，临界处交给原来的精查。
const edgePad = (x, d) => EPS + (Math.abs(x) + Math.abs(d)) * (8 * Number.EPSILON);
const margin = (x, d) => 0.5 + EPS + (Math.abs(x) + Math.abs(d)) * (4 * Number.EPSILON);
const lowEdge = (lo, d) => lo + d - edgePad(lo, d);
const highEdge = (hi, d) => hi + d + edgePad(hi, d);
const lowCell = (lo, d) => Math.floor(lo + d - margin(lo, d));
const highCell = (hi, d) => Math.floor(hi + d + margin(hi, d));

// 只把之前的间距当候选。在本次绝对坐标下确认机身从起点一直挡到前一格，
// 落点处机身已经错开、两组分拣器的横向范围也分开，才可省掉逐格试探。
function shiftedStop(u, tx, ty, last, stop) {
  if (stop <= tx || !Number.isSafeInteger(tx) || !Number.isSafeInteger(stop)) return false;
  if (u.bodies.length !== 1 || last.bodies.length !== 1 || last.solid) return false;
  const b = u.bodies[0], o = last.bodies[0];
  if (b.solid) return false;
  if (u.spans.length && last.u.spans.length &&
      !(lowEdge(u.frame.arm0, stop) > highEdge(last.u.frame.arm1, last.tx))) return false;
  const r = { x: b.x + tx, y: b.y + ty, w: b.w, h: b.h };
  if (!overlap(r, o)) return false;
  r.x = b.x + (stop - 1);
  if (!overlap(r, o)) return false;
  r.x = b.x + stop;
  return !overlap(r, o);
}

// 行内从右向左查。right 包括此前所有块的最右格，不会漏掉隔着一台伸来的分拣器。
function rowPosition(row, u, tx, ty, overBody, trial = { spans: null }) {
  const last = row[row.length - 1];
  tx = Math.max(tx, last.tx + Math.floor(last.u.frame.x0 - u.frame.x0));
  // 只复用紧邻普通块单独挡到哪里。空位有指定起点，不参与。更早的块仍从右向左逐一查。
  const pair = !last.u.hole && u.pair;
  const same = pair && pair.left === last.u;
  const stop = same ? last.tx + (pair.stop - pair.x) : tx;
  if (same && pair.x === last.tx) tx = pair.stop;
  else if (same && overBody && shiftedStop(u, tx, ty, last, stop)) tx = stop;
  else {
    while (blocksClash(u, tx, ty, last, overBody, trial)) {
      tx++;
      trial.spans = null;
    }
    if (pair) {
      pair.left = last.u;
      pair.x = last.tx;
      pair.stop = tx;
    }
  }
  let from = row.length - 2;
  retry: for (;; tx++, from = row.length - 1, trial.spans = null) {
    const left = lowCell(u.frame.x0, tx);
    for (let i = from; i >= 0 && row[i].right >= left; i--)
      if (blocksClash(u, tx, ty, row[i], overBody, trial)) continue retry;
    return tx;
  }
}

// 整图按列登记整块。每列倒着查，保留截至该块的最高点，低于新块就不再往前找。
// 同一块可能在多列登记，一次试放里只比一次。分拣器精查仍按原来的桶边界和端点距离判定。
function occupancy(overBody, W = 0) {
  // 通常四格一列。很宽的稀疏图改用宽列，避免按空白跨度分配。列宽只影响粗筛。
  const stride = Math.max(4, Math.ceil(W / 256));
  // 负坐标放在第 0 列，最右列至多为 257。
  const column = (x) => 1 + Math.min(256, Math.max(-1, Math.floor(x / stride)));
  const columns = [];
  let seq = 0;
  // 换高度时复用横向范围和已登记块的上沿。首行可能来自别的宽度，列号仍按当前列宽取。
  const fits = (u, tx, ty, trial = { spans: null }, block = null) => {
    const left = block?.left ?? lowEdge(u.frame.x0, tx);
    const end = block?.end ?? highEdge(u.frame.x1, tx);
    const x0 = column(left), x1 = column(end);
    const bottom = lowEdge(u.frame.low ?? frameOf(u).low, ty);
    seq++;
    for (let x = x0; x <= x1; x++) {
      const col = columns[x];
      if (!col) continue;
      for (let j = col.length - 1; j >= 0 && col[j].top >= bottom; j--) {
        const p = col[j].p;
        if (p.seen === seq) continue;
        p.seen = seq;
        if (p.top >= bottom && p.left <= end && p.end >= left && blocksClash(u, tx, ty, p, overBody, trial)) return false;
      }
    }
    return true;
  };
  const put = (u, tx, ty, spans = null, block = null) => {
    const p = placed(u, tx, ty, spans, block);
    const x0 = column(p.left), x1 = column(p.end);
    p.top = highEdge(u.frame.high ?? frameOf(u).high, ty);
    for (let x = x0; x <= x1; x++) {
      const col = (columns[x] ??= []);
      const top = Math.max(p.top, col.length ? col[col.length - 1].top : -Infinity);
      col.push({ p, top });
    }
  };
  return { fits, put };
}

/**
 * 一排一排：units 照给的顺序从左往右贴紧排成一行，底边对齐（机器位置是整格，底边差不到半格），排到宽度 W 另起一行。
 * 一行排好后整行往下贴：在上一行之上找最低的、整行都不撞的位置。返回每块的平移和占到的高度。
 * street：{ every, gap } 时行和行之间留供电道放卫星配电站（整宽空出 gap 格高，分拣器也不进）：一行的顶离最近的供电线
 * （底边、上一条道的中线）超过 every 格，就把这一行整行抬到已排好的最高处上面 gap 格。
 * holes：{ every, half, pads } 时在行里留供电的空位：空位当一台只有身子的块（中心到边 half 格，pads 时四面再让出两边那两台该让
 * 卫星配电站的 pad 格；同一种机器挨着排，上下几行多半也是这种），别的机器、分拣器都不进；
 * 每开一行估它落在哪（已排好的最高处往上半行），到了下一条空位线（隔 every 格一条，第一条在 every / 2）就是排空位的一行，
 * 行里隔 every 格放一个，一排一排错开半个 every；holes.before（块的编号）时不按网格，排到这几块时在它前面放一个，
 * 再有 holes.swap 时空位顶掉那一块的位置、那一块挪到最后排
 */
function packShelves(units, W, overBody, street = null, holes = null, band = null, prefix = null) {
  // 只往更宽处复用。记住这次没放下的最小右沿；还够不着它时，原先的换行和跳过空位都不会改变。
  let nextEdge = Infinity, bandStop = Infinity;
  const tooWide = (x) => {
    if (!(x > W + EPS)) return false;
    nextEdge = Math.min(nextEdge, x);
    return true;
  };
  const all = occupancy(overBody, W);
  const at = new Map();
  const holesAt = []; // 放了的空位：{ x, cy 这一行身子的中心, tall, row 供电行的第几行（不是供电行的空位为 0） }
  let top = 0;
  let line = -Infinity; // 上一行的底边
  let floor = -Infinity; // 最近一条供电道的上沿：之后的行整行在它上面
  let power = 0; // 最近一条供电线
  // 一行整行往下贴到哪（在上一行之上、整行都不撞的最低处）
  const dropOf = (row, keep = null) => {
    const lo = Math.min(...row.map(({ u, ty }) => u.frame.y0 + ty));
    let by = Math.max(line + 1, 0, Math.ceil(floor - lo - EPS));
    // 首行没有下方邻居。
    if (line === -Infinity) {
      if (keep) for (let i = 0; i < row.length; i++) keep[i] = row[i].spans;
      return by;
    }
    const trial = { spans: null, step: 1, rowY: 0, by: 0 };
    // 每次换高度都从原始段重算。整行通过时，keep 中只会留下这一轮的结果。
    retry: for (;;) {
      trial.by = by;
      trial.step = 1;
      for (let i = 0; i < row.length; i++) {
        const { u, tx, ty, spans } = row[i];
        trial.rowY = ty;
        trial.spans = by === 0 ? spans : null;
        if (!all.fits(u, tx, ty + by, trial, row[i])) {
          by += trial.step;
          continue retry;
        }
        if (keep) keep[i] = trial.spans;
      }
      return by;
    }
  };
  const close = (row) => {
    const lo = Math.min(...row.map(({ u, ty }) => u.frame.y0 + ty));
    const keep = [];
    const dropped = dropOf(row, keep);
    let by = dropped;
    if (street && at.size && Math.max(...row.map(({ u, ty }) => u.frame.y1 + ty)) + by > power + street.every + EPS) {
      floor = top + street.gap;
      power = top + street.gap / 2;
      by = Math.max(by, Math.ceil(floor - lo - EPS));
    }
    // 供电道可能把整行抬高。只移交位置没变的形状，整图的登记记录始终新建，首行可以继续复用。
    for (let i = 0; i < row.length; i++) {
      const { u, tx, ty } = row[i];
      all.put(u, tx, ty + by, by === dropped ? keep[i] : null, row[i]);
      at.set(u, [tx, ty + by]);
      top = Math.max(top, u.frame.y1 + ty + by);
      right = Math.max(right, u.frame.x1 + tx);
      if (u.hole) holesAt.find((h) => h.u === u).cy = ty + by;
    }
    line = by;
  };
  let row = [];
  const place = (u, minTx = -Infinity) => {
    const ty = Math.round(-u.base);
    const tx = Math.max(Math.ceil(-u.frame.x0 - EPS), minTx);
    const trial = { tx, ty, spans: null };
    if (row.length) trial.tx = rowPosition(row, u, tx, ty, overBody, trial);
    return trial;
  };
  // 空位默认底边对齐（low）：3×3 的空位在熔炉行（身子 2.4 高、行距 3）里往上多出 1 格、把上一行顶高 1 格，配电站半截挂在机器堆底下，
  // 最底下一行（上面一行多半要让）只有这样放得进；按网格留的、原来定点的两路都照旧这样。holes.align（整体规划的那一路）和供电行的空位
  // 改成和旁边那台机器的身子同心（ref：这一行里它前面那块，没有就是它后面那块），不顶高下一行，配电站离上下两行都不用让才放得进。
  // tall：往上多占 1 格（供电行的第一行：把第二行顶高 1 格，配电站骑在两行之间时离上下两边要让的机器才够 1.5 格）
  const hole = (h, ref, tall = false, low = false, kind = 'before') => {
    const cy = ref ? ref.bodies[0].y + Math.round(-ref.base) : h;
    const u = { members: [], bodies: [{ x: 0, y: tall ? 0.5 : 0, w: 2 * h, h: 2 * h + (tall ? 1 : 0), solid: true }], spans: [], frame: { x0: -h, x1: h, y0: -h, y1: h + (tall ? 1 : 0), low: -h, high: h + (tall ? 1 : 0) }, base: low ? -h : -cy, hole: { cy, tall, kind } };
    return u;
  };
  let line2 = holes?.every ? holes.every / 2 : Infinity; // 下一条空位线
  let odd = false;
  let holeX = Infinity; // 这一行下一个空位在哪
  const startRow = (u) => {
    holeX = Infinity;
    if (bandRow === 1) {
      bandRow = 2;
      rowHoles = bands[0].holesX.slice();
      bandTall = false;
    } else if (bandRow === 2) {
      bandRow = 0;
      rowHoles = [];
      bands.shift();
    }
    if (!holes?.every || top + (u.frame.y1 - u.frame.y0) / 2 < line2 - EPS) return;
    holeX = holes.every * (odd ? 1 : 0.5);
    odd = !odd;
    line2 += holes.every;
  };
  // 到了下一条供电行的高度：把不用让的块插到队里（从 i 起），这一行按供电行排。后面还有供电行时只给这一条两行的量（加上空位占的），
  // 剩下的留给后面的；最后一条拿走全部
  const startBand = (queue, i) => {
    if (!bands.length || bandRow || !bandLeft.length || top < bands[0].y - EPS) return false;
    let take = bandLeft.length;
    if (bands.length > 1) {
      let used = bands[0].holesX.length * 3;
      for (take = 0; take < bandLeft.length && used < 2 * W - EPS; take++) used += Math.ceil(bandLeft[take].frame.x1 - bandLeft[take].frame.x0 - EPS);
      // 供电行按两倍宽度取块。还有块没取完时，更宽的图可能多取一块。
      if (take < bandLeft.length) bandStop = Math.min(bandStop, used);
    }
    queue.splice(i, 0, ...bandLeft.splice(0, take));
    bandRow = 1;
    rowHoles = bands[0].holesX.slice();
    bandTall = !!bands[0].tall;
    return true;
  };
  const add = (u, p) => {
    const block = placed(u, p.tx, p.ty, p.spans);
    block.right = Math.max(row.length ? row[row.length - 1].right : -Infinity, highCell(u.frame.x1, p.tx));
    row.push(block);
    if (u.hole) holesAt.push({ x: p.tx, cy: p.ty, tall: u.hole.tall, kind: u.hole.kind, row: bandRow, u }); // cy 先记行内的，整行贴下去（close）时再加上
  };
  // 供电行（band：{ units 不用让的块, at 每条供电行从哪个高度起, holesX 每条供电行里空位的横坐标, tall 第一行的空位往上多占 1 格 }）：
  // 排到 top 过了 at 时把这些块插进队里接着排，头两行在 holesX 这几处放空位（第二行的和第一行的对齐，配电站骑在两行之间）
  const bands = band ? band.at.map((y, i) => ({ y, holesX: band.holesX[i], tall: band.tall[i] })) : [];
  let bandRow = 0; // 现在排的是供电行的第几行（0 不是）
  let rowHoles = []; // 这一行还没放的空位横坐标
  let bandLeft = band ? band.units.slice() : [];
  let bandTall = false;
  // 换位顶掉的块（holes.swap）先放着，哪一行排满前右头还空得下就塞进去，最后还剩的接着往后排
  const spare = [];
  // （塞了会让这一行整行抬高的不塞：别种机器的分拣器常和上下行的撞）
  // 也不塞出已经排好的那几行的右沿（W 只是上限，各行常排不满，塞出去整张就宽了）
  let right = 0;
  const fillSpare = () => {
    const edge = Math.min(W, Math.max(right, ...row.map(({ u, tx }) => u.frame.x1 + tx)));
    for (let k = 0; k < spare.length; k++) {
      const p = place(spare[k]);
      const end = spare[k].frame.x1 + p.tx;
      if (end > edge + EPS) {
        if (edge === W) nextEdge = Math.min(nextEdge, end); // 只在宽度限制了填空时记右沿
        continue;
      }
      if (row.length && dropOf([...row, { u: spare[k], ...p }]) > dropOf(row)) continue;
      add(spare[k], p);
      spare.splice(k--, 1);
    }
  };
  const newRow = (u, queue, i) => {
    if (holes?.fill) fillSpare();
    close(row);
    row = [];
    startRow(u);
    if (queue && startBand(queue, i)) return queue[i];
    return u;
  };
  const queue = units.slice();
  if (band && !startBand(queue, 0) && !units.length) queue.push(...bandLeft), (bandLeft = []);
  if (queue.length) startRow(queue[0]);
  // 首行没有空位，队列也没插过块时，宽度只影响在哪换行。新行另建 row，留下来的首行能从上次没放下的那块接着排。
  // 整张的占位、行高和下一次要换行的右沿仍从头算。宽度倒退就另起一份首行。
  if (prefix && !band && !holes?.before && holeX === Infinity && Number.isFinite(W)) {
    if (W >= prefix.width) row = prefix.row;
    prefix.width = W;
    prefix.row = row;
  }
  const holed = new Set();
  for (let i = row.length; i < queue.length || spare.length || bandLeft.length; i++) {
    if (i === queue.length) queue.push(spare.length ? spare.shift() : bandLeft.shift()); // 供电行还没插进去（没排到那个高度）就接在最后
    const u = queue[i];
    let p = place(u);
    // 供电行里到了空位的地方：先放一个空位（正好放在规划的横坐标上，前面空着就空着；放不进这一行的不放）
    while (rowHoles.length && p.tx + u.frame.x1 > rowHoles[0] - 1.5 - EPS) {
      const X = rowHoles.shift();
      const h = hole(1.5, row[row.length - 1]?.u ?? u, bandTall, false, 'band');
      const q = place(h, X);
      if (tooWide(h.frame.x1 + q.tx)) continue;
      add(h, q);
      p = place(u);
    }
    // 定点的空位（holes.before：块的编号）：排这一块之前先放一个（这一行放不下就放到下一行头上）；
    // holes.swap 时空位顶掉这一块的位置，这一块先放着（后面的块不跟着往后挤）：holes.fill 时塞进哪一行右头的空余，不然排到最后
    if (holes?.before?.has(u.key) && !holed.has(u.key)) {
      holed.add(u.key);
      const h = hole(holes.half + (holes.pads ? Math.max(u.pad, row[row.length - 1]?.u.pad ?? 0) : 0), row[row.length - 1]?.u ?? u, false, line === -Infinity || !holes.align);
      let q = place(h);
      if (tooWide(h.frame.x1 + q.tx) && row.length) {
        newRow(u);
        q = place(h);
      }
      if (tooWide(h.frame.x1 + q.tx)) return null;
      add(h, q);
      if (holes.swap) {
        spare.push(u);
        continue;
      }
      p = place(u);
    }
    // 到了空位的地方：先放一个空位（这一行放不下了就不放）
    while (holes?.every && p.tx + u.frame.x0 >= holeX - holes.half - EPS) {
      const h = hole(holes.half + (holes.pads ? Math.max(u.pad, row[row.length - 1]?.u.pad ?? 0) : 0), row[row.length - 1]?.u ?? u, false, true, 'grid');
      const q = place(h);
      if (tooWide(h.frame.x1 + q.tx)) {
        holeX = Infinity;
        break;
      }
      add(h, q);
      holeX += holes.every;
      p = place(u);
    }
    if (tooWide(u.frame.x1 + p.tx)) {
      if (!row.length) return null; // 这个宽度连这一块都放不下
      if (newRow(u, queue, i) !== u) {
        i--; // 这一行起开供电行：插进来的块排在前头，这一块等会儿再排
        continue;
      }
      p = place(u);
      if (tooWide(u.frame.x1 + p.tx)) return null;
    }
    add(u, p);
  }
  if (row.length) close(row);
  return { at, top, holesAt, width: W, nextEdge, bandStop };
}

/**
 * 重新摆放 DSQ 出的建筑表（不改它的对象）：返回新的建筑表（index、上下游重新编号；DSQ 的电力感应塔换成重新放的）。
 * opt.aspect：外框想要的长宽比（宽 ÷ 高，默认 16/9，只拿来在几种宽度里挑）；opt.sorterOverBody：分拣器能不能伸进别的机器的碰撞框（默认能）；
 * opt.zoneAt：带子区放在机器那一圈的哪儿 { side, offset }（perimeter.js；默认照挑中的那条边、从起点放）；
 * opt.station：接物流站 { pile 出货叠几层 }（station.js：原料、产物带挪到站口上；接不了时照不接的出，zone.stationSkip 写为什么）；
 * opt.partShift：接了站时各块（站、中间产物带）在默认位置上再挪多少格 [[dx, dy], …]（页面上拖的；放不下时整个不挪，zone.shiftRejected 为真）；
 * opt.power：'substation' 放卫星配电站，别的放电力感应塔（行里留空位 HOLES、行间留供电道 STREETS 都试，挑外框小的）；opt.wide：化工厂、精炼厂高纬度间距展开；
 * opt.lat：按「建设纬度」哪一档排（equator / mid / high / polar，或者 crossBands 给的一条带；给了就不看 opt.wide；geoOf）；
 * opt.limits：{ maxWidth, maxHeight, maxAspect } 左栏的宽、长、长宽比上限（挑宽度时先挑守得住的，守不住照最好的出，zone.limitMiss 为真）。
 * 返回 { buildings, towers 塔数, uncovered 没够着的（工厂、分拣器、喷涂机、站）, missed 框里够不着的 [x, y, 块的编号], fixed 挑中的 { order 顺序, W 宽度 },
 *   zone: { side, offset, zone 带子区（连站）原来的外框, machines 机器的外框, box 放好的外框, stations,
 *   parts: [{ kind, members 建筑编号, box, center 站心, shift }]（接了站时）, span 站心至少隔几格 } }
 */
export function repack(buildings, opt = {}) {
  setStation(opt.station?.type);
  // 不配电（opt.power 空）：不放任何供电设施，也不做那些为放塔留空位/供电道的排布。repackOnce 里 missed/uncovered 会是空/0，
  // 下面所有「够不着的点再补空位」的分支自然跳过，只按紧密排布挑一次。
  if (!opt.power) return repackOnce(buildings, { ...opt, street: null, holes: null, band: null, seeds: null });
  if (opt.street !== undefined) return repackOnce(buildings, opt);
  // 先试行里留空位（从稀往密），再试供电道
  const type = opt.power === 'substation' ? 'substation' : 'tesla';
  const tries = [...HOLES[type].map((holes) => ({ kind: 'grid', holes })), ...STREETS[type].map((street) => ({ kind: 'street', street }))];
  // 留不留、怎么留只看默认位置（带子区、各块都没拖）：拖过以后复制时机器不跟着变
  const plain = !opt.zoneAt && !opt.partShift;
  let copy = cloneBuilding;
  const probe = (t) => repackOnce(buildings, { ...opt, zoneAt: undefined, partShift: undefined, street: null, holes: null, ...t, kind: undefined }, null, copy);
  let out = probe({});
  const plainOut = out;

  let pick = {};
  // 机器不多的每种都试（默认位置全够得着也试：放在外面的供电会撑大外框），挑都够得着里分（同挑宽度：外框按占地的面积，偏离长宽比加罚；
  // 有宽长上限时先挑守得住的）最小的；多的（每试一种都得整张重排）挑头一个都够得着的
  const all = buildings.filter((b) => MACHINES.has(b.itemId)).length <= 600;
  // 要试完全部供电方案的图才值得逐座核对一次格式。后面的试排和重试始终从没挪过的 buildings 开始。
  if (all) copy = buildingCopier(buildings);
  const aspect = opt.aspect ?? 16 / 9;
  const latBand = opt.lat ? (typeof opt.lat === 'object' ? opt.lat : latZone(opt.lat)) : null;
  const cost = (r) => {
    const f = footprint(r.buildings, geoOf(opt));
    const [w, h] = [f.x1 - f.x0, f.y1 - f.y0];
    // 按「建设纬度」排：照放好供电以后实际占的格数（同 index.js 的 sizeArea）比那档的纬度带，超出的排在放得下的后面、超得少的在前
    // （外面照它估要多分几份）；放得下的照常比
    if (latBand) {
      const c = cellSize(footprint(r.buildings));
      const over = Math.max(c.h / latBand.rows, c.w / latBand.cells);
      if (over > 1 + EPS) return 1e13 * over;
    }
    return (r.zone?.limitMiss ? 1e12 : 0) + w * h * (1 + 0.4 * Math.abs(Math.log(w / h / aspect)));
  };
  let fewest = out.uncovered;
  const consider = (t, r) => {
    if (r && (r.uncovered < fewest || (!r.uncovered && !fewest && cost(r) < cost(out) - EPS))) [fewest, pick, out] = [r.uncovered, t, r];
  };
  // 带子区折了，上面那块空地就没了（原来供电常放那儿）：机器不多的也试不折的，放好供电再比
  if (all) consider({ kind: 'nofold', fold: false }, probe({ fold: false }));
  // 挑宽度时的分是放供电之前估的（机器那几行加带子区），几种宽度常差不多、放好供电以后谁好不一定：机器不多的再拿估分排前面、
  // 宽度和已经排过的差 ALT_APART 格以上的 ALT_WIDTHS 种，照各自的顺序和宽度排一遍，按放好供电以后的分挑
  if (all && plainOut.alts) {
    const done = [plainOut.fixed.W];
    for (const a of plainOut.alts) {
      if (done.length > ALT_WIDTHS) break;
      if (a.fit !== plainOut.alts[0].fit || done.some((W) => Math.abs(W - a.W) < ALT_APART)) continue;
      done.push(a.W);
      const t = { kind: 'width', fixed: { order: a.oi, W: [a.W] } };
      consider(t, probe(t));
    }
  }
  // 照默认那张的顺序，宽度在它的往上 k 格里挑（只重排这几种，比整张换排法便宜得多）
  const around = (k, from = out) => ({ order: from.fixed.order, W: Array.from({ length: k + 1 }, (_, i) => from.fixed.W + i) });
  // 定点留空位（机器不多的）：默认那张框里够不着的机器、分拣器扎堆的地方，挑一块在它前面留空位，再排再看，还有够不着的再补，最多几轮
  if (all && out.missed.length) {
    const { half, pads } = HOLES[type][0];
    const reach = powerReach(type).cover - AIM_SLACK[type];
    const fixed = around(AIM_WIDEN[type]);
    const before = new Set();
    let r = out;
    for (let k = 0; k < AIM_ROUNDS && r?.missed.length; k++) {
      const add = aimHoles(r.missed, reach, before);
      if (!add.length) break;
      for (const key of add) before.add(key);
      const t = { kind: 'aim', holes: { half, pads, before: new Set(before) }, fixed };
      r = probe(t);
      consider(t, r);
    }
  }
  // 卫星配电站换位留空位（机器不多的）：在够不着的那片附近挑自己和四周都不用给配电站让的块（熔炉、制造台、单层研究站这类），
  // 空位顶掉它的位置、它挪到最后排（别的行不跟着挤，挤掉的进最后一行的空余）；同样照默认那张的顺序、宽度往上几格里排，最多补几轮
  if (all && type === 'substation' && plainOut.missed.length) {
    const { half, pads } = HOLES[type][0];
    const reach = powerReach(type).cover - AIM_SLACK[type];
    const fixed = around(AIM_WIDEN[type], plainOut);
    // 挤掉的塞不塞进别的行右头的空余（fill）、空位底边对齐还是和机器同心（align：同心的不顶高下一行，顶掉的块四周都不用让时配电站放得进），
    // 四种各自从头补到底
    for (const fill of [false, true])
      for (const align of [false, true]) {
        const before = new Set();
        let r = plainOut;
        for (let k = 0; k < AIM_ROUNDS && r?.missed.length; k++) {
          const add = swapSites(r, reach, before);
          if (!add.length) break;
          for (const key of add) before.add(key);
          const t = { kind: 'swap', holes: { half, pads, before: new Set(before), swap: true, fill, align }, fixed };
          r = probe(t);
          consider(t, r);
        }
      }
  }
  // 卫星配电站整体规划（机器不多的）：框里的空地和顶掉不用让的机器留 3×3 空位，规划的位置交给放配电站那一步先放；同样照默认那张的顺序、宽度往上几格里排
  if (all && type === 'substation' && plainOut.missed.length) {
    const plan = planSites(plainOut, type, geoOf(opt));
    if (plan) {
      const { half, pads } = HOLES[type][0];
      const fixed = around(AIM_WIDEN[type], plainOut);
      for (const fill of [true, false]) {
        const t = { kind: 'plan', holes: { half, pads, before: plan.before, swap: true, fill, align: true }, seeds: plan.seeds, fixed };
        consider(t, probe(t));
      }
    }
  }
  // 供电行（机器不多的卫星配电站）：不用让的块排成两行一条的供电行插在规划的高度，空位对齐、配电站骑在两行之间
  if (all && type === 'substation' && plainOut.missed.length)
    for (const band of planBands(plainOut, type, !opt.station)) {
      const t = { kind: 'band', band, fixed: around(AIM_WIDEN[type], plainOut) };
      consider(t, probe(t));
    }
  // 机器多的电力感应塔：空位要一档档往密里试（稀的够不着），整张换排法一档就要好几秒，先照默认那张的顺序、宽度往上几格里排，
  // 各档都够不着再整张搜（卫星配电站头一两档就够得着，照旧整张搜）
  const quick = all || type !== 'tesla' ? [] : HOLES[type].map((holes) => ({ kind: 'grid', holes, fixed: around(QUICK_WIDEN) }));
  if (fewest || all)
    for (const t of [...quick, ...tries]) {
      if (!fewest && !all) break;
      consider(t, probe(t));
    }
  const final = plain ? out : repackOnce(buildings, { ...opt, street: null, holes: null, ...pick, kind: undefined }, null, copy);
  if (final) final.picked = pick.kind ?? 'plain'; // 挑中了哪一路（只给量的脚本看）
  return final;
}
/** 挑宽度：放好供电再比的另外几种（ALT_WIDTHS 种，彼此、和默认那张的宽度差 ALT_APART 格以上） */
const ALT_WIDTHS = 2;
const ALT_APART = 3;
/** 定点补空位：空位离要够着的点让出的格数（插空位会把后面的机器往右挤，空位也不正好落在要的地方）；宽度在原来的往上几格里挑；最多补几轮 */
const AIM_SLACK = { substation: 4, tesla: 2 };
const AIM_WIDEN = { substation: 6, tesla: 2 };
const AIM_ROUNDS = 4;
/** 机器多的电力感应塔按网格留空位先快排：宽度在默认那张的往上几格里挑 */
const QUICK_WIDEN = 6;
/**
 * 定点留空位放在哪几块前面：够不着的点（[x, y, 块的编号]）里挑一个当中心，reach 以内够不着的点最多的，划掉再挑，直到都划掉；
 * 每个中心取离它最近的、还没留过空位的那块
 */
function aimHoles(points, reach, used) {
  const left = points.slice();
  const out = [];
  const near = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 <= reach * reach;
  while (left.length) {
    let best = null;
    for (const p of left) {
      let n = 0;
      for (const q of left) if (near(p, q)) n++;
      if (!best || n > best.n) best = { p, n };
    }
    const c = best.p;
    let key = null;
    let d = Infinity;
    for (const q of points) {
      const e = (q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2;
      if (q[2] != null && !used.has(q[2]) && !out.includes(q[2]) && e < d) [key, d] = [q[2], e];
    }
    if (key != null) out.push(key);
    for (let i = left.length - 1; i >= 0; i--) if (near(c, left[i])) left.splice(i, 1);
  }
  return out;
}
/**
 * 带子区折不折、怎么折（不接站时）：只有地面上的带子（有喷涂机、高处的带子时不折），DSQ 原样一条链一列、各列挨着、从同一行往上排。
 * 比平均长 1.5 倍以上的链折成几列蛇形（上去、拐一格、下来），每列最高 H 节（不折的那些里最长那条，至少平均长、2 节），列数最少；
 * 别的整条不动，只往左挤。原料链的带头（贴了标签的口）留在最上一行，产物链最后一列往上走、带尾在最上一行；口都在朝外那头，同 DSQ。
 * 返回 { chains（照列从左到右）, x0 第一列, y0 底行, top 最长那条的节数, options: [[H, 宽, 高]…]（头一个是不折，第二个是折） }，折不了返回 null
 */
function foldPlan(zone) {
  if (zone.some((b) => !BELTS.has(b.itemId) || b.localOffset[0].z > 0.01)) return null;
  const at = new Map(zone.map((b) => [b.index, b]));
  const fed = new Set(zone.map((b) => b.outputObjIdx).filter((i) => at.has(i)));
  const chains = [];
  for (const b of zone) {
    if (fed.has(b.index)) continue;
    const nodes = [];
    for (let n = b; n && nodes.length <= zone.length; n = at.get(n.outputObjIdx)) nodes.push(n);
    chains.push({ nodes, kind: nodes[0].parameters?.iconId ? 'in' : nodes[nodes.length - 1].parameters?.iconId ? 'out' : 'mid' });
  }
  if (!chains.length || chains.reduce((a, c) => a + c.nodes.length, 0) !== zone.length) return null;
  const y0 = Math.min(...zone.map((b) => b.localOffset[0].y));
  const xOf = (c) => c.nodes[0].localOffset[0].x;
  for (const c of chains) {
    const ys = c.nodes.map((n) => n.localOffset[0].y).sort((a, b) => a - b);
    if (c.nodes.some((n) => Math.abs(n.localOffset[0].x - xOf(c)) > EPS) || ys.some((y, i) => Math.abs(y - y0 - i) > EPS)) return null;
  }
  chains.sort((a, b) => xOf(a) - xOf(b));
  if (chains.some((c, i) => i && Math.abs(xOf(c) - xOf(chains[i - 1]) - 1) > EPS)) return null;
  // 只折比平均长 1.5 倍以上的，折成和不折的那些里最长的一样高（至少平均长、2 节），列数最少
  const lens = chains.map((c) => c.nodes.length);
  const top = Math.max(...lens);
  const avg = lens.reduce((a, n) => a + n, 0) / lens.length;
  const H = Math.max(2, Math.ceil(avg), ...lens.filter((n) => n <= 1.5 * avg));
  const options = [[top, chains.length, top]];
  if (H < top) options.push([H, lens.reduce((a, n) => a + (n <= H ? 1 : Math.ceil(n / H)), 0), H]);
  return { chains, x0: xOf(chains[0]), y0, top, options };
}
/** 照 foldPlan 折成每列最高 H 节：位置、朝向（每节朝着下一节，最后一节顺着它那一列）改在原来的对象上 */
function layFold(f, H) {
  const HEADING = { '0,1': 0, '1,0': 90, '0,-1': 180, '-1,0': 270 };
  let x = f.x0;
  for (const c of f.chains) {
    const n = c.nodes.length;
    if (n <= H) {
      for (const b of c.nodes) for (const p of new Set(b.localOffset)) p.x = x;
      x += 1;
      continue;
    }
    const m = Math.ceil(n / H);
    // 原料：第一列满、从顶上往下流（带头在最上一行），不满的在最后；产物：不满的那列放最前，最后一列满、往上走（带尾在最上一行）；
    // 中间产物同原料的分法、第一列往上
    const out = c.kind === 'out';
    const first = out ? n - (m - 1) * H : H; // 第一列几节
    const d0 = c.kind === 'in' || (out && m % 2 === 0) ? -1 : 1;
    const pos = c.nodes.map((_, k) => {
      const col = k < first ? 0 : 1 + Math.floor((k - first) / H);
      const j = k < first ? k : (k - first) % H;
      const len = col ? H : first;
      const d = col % 2 ? -d0 : d0;
      // 不满的第一列（产物）贴着它拐弯的那头：往上的占顶上几格、往下的占底下几格
      const lo = col === 0 && len < H && d > 0 ? H - len : 0;
      return [x + col, d > 0 ? f.y0 + lo + j : f.y0 + len - 1 - j, d];
    });
    c.nodes.forEach((b, k) => {
      const [px, py, d] = pos[k];
      const next = pos[k + 1];
      const yaw = next ? HEADING[`${next[0] - px},${next[1] - py}`] : d > 0 ? 0 : 180;
      for (const p of new Set(b.localOffset)) [p.x, p.y] = [px, py];
      b.yaw = [yaw, yaw];
    });
    x += m;
  }
}
/**
 * 换位留空位顶掉哪几块：够不着的点里挑一个当中心（reach 以内够不着的点最多的），reach 以内挑离它最近的、自己和四周 3 格内的块都不用
 * 给卫星配电站让的那块（精炼厂、化工厂、对撞机、叠层研究站要让 1~1.5 格，空位要 6×6，比这几种一行高，整行都会撑开），
 * 划掉它够得着的点（和中心附近的）再挑。r：上一张的 missed、spots（每块排好的外框、要让几格）
 */
function swapSites(r, reach, used) {
  const near = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 <= reach * reach;
  const mid = (s) => [(s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2];
  const free = r.spots.filter((s) => !s.pad && !used.has(s.key) && !r.spots.some((o) => o.pad > 0 && o.x0 < s.x1 + 3 && o.x1 > s.x0 - 3 && o.y0 < s.y1 + 3 && o.y1 > s.y0 - 3));
  const left = r.missed.slice();
  const out = [];
  while (left.length) {
    let best = null;
    for (const p of left) {
      let n = 0;
      for (const q of left) if (near(p, q)) n++;
      if (!best || n > best.n) best = { p, n };
    }
    const c = best.p;
    let site = null;
    for (const s of free) if (!out.includes(s.key) && near(mid(s), c) && (!site || (mid(s)[0] - c[0]) ** 2 + (mid(s)[1] - c[1]) ** 2 < (mid(site)[0] - c[0]) ** 2 + (mid(site)[1] - c[1]) ** 2)) site = s;
    if (site) out.push(site.key);
    for (let i = left.length - 1; i >= 0; i--) if (near(c, left[i]) || (site && near(mid(site), left[i]))) left.splice(i, 1);
  }
  return out;
}
/**
 * 卫星配电站放哪（照默认那张排好的位置整体规划；只给机器不多的线）：要盖住每个要供电的点，位置从两种里挑——框里的空地（不占地，
 * 带子区旁边、短行右头的空余）和顶掉一台四周都不用给配电站让的机器（熔炉、制造台、单层研究站；空位 3×3 和它同心，不顶高下一行）。
 * 带权的贪心覆盖：每次挑「新盖住的点 ÷ 代价」最大的（空地算 1、空位算 6：空位本身 3 格加顶掉那台要另找地方），彼此照 powerApart 隔开。
 * 返回 { before 顶掉哪几块, seeds 规划的位置 }；一个空位都用不上（全靠空地就够、或没有能顶的块）返回 null
 */
function planSites(r, type, wide) {
  const power = new Set([POWER.substation.itemId, TOWER]);
  const B = r.buildings.filter((b) => !power.has(b.itemId));
  const { cover, ex, half, targets, free, box, pk } = siteChecker(B, r.keepOut ?? (() => false), type, wide);
  const inBox = ([x, y]) => x - half >= box.x0 - EPS && x + half <= box.x1 + EPS && y - half >= box.y0 - EPS && y + half <= box.y1 + EPS;
  const cands = [];
  // 空地只要机器堆（连分拣器）外头的：短行右头的空余重排时会被顶掉的块塞掉，不算
  const pile = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  for (const o of r.spots) Object.assign(pile, { x0: Math.min(pile.x0, o.x0), x1: Math.max(pile.x1, o.x1), y0: Math.min(pile.y0, o.y0), y1: Math.max(pile.y1, o.y1) });
  const outPile = (x, y) => x + half <= pile.x0 + EPS || x - half >= pile.x1 - EPS || y + half <= pile.y0 + EPS || y - half >= pile.y1 - EPS;
  for (let x = Math.floor(box.x0); x <= Math.ceil(box.x1); x++) for (let y = Math.floor(box.y0); y <= Math.ceil(box.y1); y++) if (inBox([x, y]) && outPile(x, y) && free(x, y)) cands.push({ at: [x, y], cost: 1 });
  // 顶掉的块：自己不用让，3×3 的空位四周（按各块要让的距离）也碰不到要让的块
  const hit = (o, x, y) => o.x0 < x + half + o.pad - EPS && o.x1 > x - half - o.pad + EPS && o.y0 < y + half + o.pad - EPS && o.y1 > y - half - o.pad + EPS;
  for (const s of r.spots) {
    if (s.pad) continue;
    const at = [Math.round(s.bx), Math.round(s.by)];
    if (r.spots.some((o) => o.pad > 0 && hit(o, at[0], at[1]))) continue;
    cands.push({ at, cost: 6, key: s.key });
  }
  const alive = new Uint8Array(targets.length).fill(1);
  let left = targets.length;
  const gain = ([x, y]) => {
    let n = 0;
    for (let t = 0; t < targets.length; t++) if (alive[t] && (ex * (targets[t].x - x)) ** 2 + (targets[t].y - y) ** 2 <= cover * cover) n++;
    return n;
  };
  const chosen = [];
  const before = new Set();
  while (left) {
    let best = null;
    for (const c of cands) {
      if (!chosen.every((d) => powerApart(POWER[type].itemId, POWER[type].itemId, d[0] - c.at[0], d[1] - c.at[1], pk))) continue;
      const n = gain(c.at);
      if (n && (!best || n / c.cost > best.n / best.cost + EPS)) best = { ...c, n };
    }
    if (!best) break;
    chosen.push(best.at);
    if (best.key != null) before.add(best.key);
    for (let t = 0; t < targets.length; t++) if (alive[t] && (ex * (targets[t].x - best.at[0])) ** 2 + (targets[t].y - best.at[1]) ** 2 <= cover * cover) alive[t] = 0, left--;
  }
  return before.size ? { before, seeds: chosen } : null;
}
/**
 * 供电行怎么排（卫星配电站；照默认那张的机器堆算）：不用让的块（熔炉、制造台、单层研究站）排成两行一条的供电行，插在机器堆里规划的高度，
 * 两行里各留 n 个对齐的 3×3 空位，配电站骑在两行之间（第一行的空位往上多占 1 格，离上下两边要让的机器才够）。
 * 每条供电行盖住上下各 r 格（r 按横向隔 s 格算：√(R² − (s/2)²)），从底往上一条接一条；不接站时机器堆顶上（带子区旁的空地）
 * 配电站放得下，顶上那截不用供电行。n 从少往多试，取头两个排得出的（不用让的块够排 2k 行）。返回几种 { at, holesX, tall }，没有返回 []
 */
function planBands(r, type, topFree) {
  const R = powerReach(type).cover - 1;
  const pile = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  let loose = 0;
  for (const o of r.spots) {
    Object.assign(pile, { x0: Math.min(pile.x0, o.x0), x1: Math.max(pile.x1, o.x1), y0: Math.min(pile.y0, o.y0), y1: Math.max(pile.y1, o.y1) });
    if (!o.pad) loose += Math.ceil(o.x1 - o.x0 - EPS); // 机器位置是整格，一块占整数格
  }
  const W = pile.x1 - pile.x0;
  const H = pile.y1 - pile.y0;
  const topCover = topFree ? Math.sqrt(R * R - 6.5 * 6.5) - 3 : 0; // 顶上那排（横向约隔 13 格、在机器堆顶上 3 格）盖到多低
  const out = [];
  for (let n = 1; n <= 8 && out.length < 2; n++) {
    const s = W / n;
    if (s / 2 >= R - 2) continue;
    const reach = Math.sqrt(R * R - (s / 2) ** 2);
    const span = 2 * reach - 1; // 一条供电行盖多高
    const k = Math.max(1, Math.ceil((H - topCover) / span));
    if (loose < 2 * k * W * 0.9) continue; // 不用让的块排不满 2k 行
    const holesX = Array.from({ length: n }, (_, j) => Math.max(2, Math.min(Math.round(W) - 2, Math.round(s * (j + 0.5)))));
    const at = [];
    const tall = [];
    for (let i = 0; i < k; i++) {
      const c = reach - 1 + i * span - 2; // 第一行身子的中心（配电站在它上面 2 格）
      const bottom = c - 1.5 < 4; // 贴着机器堆底边的供电行：底下没有要让的，不用多占 1 格，配电站在中心上面 1 格
      at.push(bottom ? -Infinity : c - 2.5);
      tall.push(!bottom);
    }
    out.push({ at, holesX: at.map(() => holesX), tall });
  }
  return out;
}
/**
 * 空位从稀往密试（every：上下、左右隔几格一个；错开排时最远的点离空位约 0.56 个 every）：卫星配电站覆盖 20.7 格，空位 3×3 再加让的；
 * 电力感应塔覆盖 8 格，塔 0.48 格见方、离工厂的框要 0.25 格，空位半格见方就够（贴着的两台中心隔开塔要的距离，分拣器也进不来）
 */
const HOLES = {
  substation: [30, 26, 22, 18].map((every) => ({ every, half: 1.5, pads: true })),
  tesla: [16, 14, 12, 10].map((every) => ({ every, half: 0.25, pads: false })),
};
/** 供电道从宽松往紧试（every 隔几行一条，gap 多高）：卫星配电站覆盖 20.7 格，道两边各十几行都够得着；电力感应塔覆盖 8 格，道窄、隔得密 */
const STREETS = {
  substation: [{ every: 34, gap: 4 }, { every: 34, gap: 6 }, { every: 26, gap: 4 }, { every: 26, gap: 6 }, { every: 18, gap: 4 }, { every: 18, gap: 6 }],
  tesla: [{ every: 12, gap: 2 }, { every: 12, gap: 3 }, { every: 8, gap: 2 }, { every: 8, gap: 3 }, { every: 5, gap: 2 }],
};

const cloneBuilding = (b) => structuredClone(b);

// DSQ 的建筑只有坐标、朝向和参数这三项可能是对象。只给本次 repack 的原始建筑表选一次拷贝方法。
// 表里有嵌套参数、额外的对象引用或访问器时，整批沿用逐座深拷贝，保留每座建筑内部的引用关系。
function buildingCopier(buildings) {
  const enumerable = (o, k) => Object.prototype.propertyIsEnumerable.call(o, k);
  const value = (o, k) => Object.getOwnPropertyDescriptor(o, k)?.value;
  const flat = (o, root = false) => {
    if (!o || Object.getPrototypeOf(o) !== Object.prototype || Object.getOwnPropertySymbols(o).length) return false;
    for (const k of Object.keys(o)) {
      if (root && (k === 'localOffset' || k === 'yaw' || k === 'parameters')) continue;
      const v = value(o, k);
      if (typeof v !== 'number' && typeof v !== 'string') return false;
    }
    return true;
  };
  const pair = (a) => Array.isArray(a) && a.length === 2 && Object.keys(a).length === 2 && enumerable(a, 0) && enumerable(a, 1);
  for (const b of buildings) {
    if (!flat(b, true) || !enumerable(b, 'localOffset') || !enumerable(b, 'yaw') || !enumerable(b, 'parameters')) return cloneBuilding;
    const xy = value(b, 'localOffset'), yaw = value(b, 'yaw'), params = value(b, 'parameters');
    if (!pair(xy) || !pair(yaw) || typeof value(yaw, 0) !== 'number' || typeof value(yaw, 1) !== 'number') return cloneBuilding;
    const p = value(xy, 0), q = value(xy, 1);
    if (!flat(p) || (p !== q && !flat(q)) || (params !== null && (params === p || params === q || !flat(params)))) return cloneBuilding;
  }
  return (b) => {
    // 带子两端可能共用一个点，平移只挪一次。叠层研究站共用的朝向仍按建筑各拷一份。
    const p = b.localOffset[0], q = b.localOffset[1], first = { ...p };
    const copy = { ...b };
    copy.localOffset = [first, p === q ? first : { ...q }];
    copy.yaw = [b.yaw[0], b.yaw[1]];
    copy.parameters = b.parameters === null ? null : { ...b.parameters };
    return copy;
  };
}

function repackOnce(buildings, opt, retryHeights = null, copy = cloneBuilding) {
  const B = buildings.map(copy);
  const isMachine = (b) => !!b && MACHINES.has(b.itemId);
  // 叠着的研究站跟最下面那台；分拣器两头都接工厂的（无带流里没有，保险起见）两块并成一块
  const root = new Map();
  const find = (i) => (root.get(i) === i ? i : (root.set(i, find(root.get(i))), root.get(i)));
  for (const b of B) if (isMachine(b)) root.set(b.index, b.index);
  for (const b of B) if (isMachine(b) && b.localOffset[0].z > 0.01 && isMachine(B[b.inputObjIdx])) root.set(find(b.index), find(b.inputObjIdx));
  for (const b of B) if (SORTERS.has(b.itemId) && isMachine(B[b.inputObjIdx]) && isMachine(B[b.outputObjIdx])) root.set(find(b.inputObjIdx), find(b.outputObjIdx));
  const units = new Map();
  const zone = [];
  for (const b of B) {
    if (b.itemId === TOWER) continue;
    let r = isMachine(b) ? find(b.index) : null;
    if (SORTERS.has(b.itemId)) r = isMachine(B[b.inputObjIdx]) ? find(b.inputObjIdx) : isMachine(B[b.outputObjIdx]) ? find(b.outputObjIdx) : null;
    if (r == null) {
      zone.push(b);
      continue;
    }
    const u = units.get(r) ?? units.set(r, { key: r, members: [], bodies: [], spans: [], kind: `${B[r].itemId}:${yawOf(B[r])}` }).get(r);
    u.members.push(b);
    if (isMachine(b) && b.localOffset[0].z <= 0.01) u.bodies.push(bodyOf(b, geoOf(opt), true));
    if (SORTERS.has(b.itemId)) u.spans.push(spanOf(b, B));
  }
  const list = [...units.values()];
  for (const u of list) {
    u.pair = { left: null, x: 0, stop: 0 }; // 本轮每块只留上一次紧邻试放，不跨重排
    u.frame = frameOf(u);
    u.base = Math.min(...u.bodies.map((b) => b.y - b.h / 2));
  }
  // 卫星配电站离这一块要让多少（substationPad 四边里最大的）：行里留空位时空位两边照它让
  for (const u of list) {
    const b = u.members.find((x) => isMachine(x) && x.localOffset[0].z <= 0.01);
    const stacked = u.members.some((x) => isMachine(x) && x.localOffset[0].z > 0.01);
    u.pad = Math.max(0, ...Object.values(substationPad({ kind: KIND[b.itemId], levels: stacked ? 2 : 1 }).margin ?? {}));
  }
  // 同一种机器挨着排；种与种的先后试三种：照 DSQ 的顺序（按生产链）、高的在前、矮的在前
  const first = (u) => u.members[0].index;
  const tall = (u) => u.frame.y1 - u.frame.y0;
  const kindAt = new Map();
  for (const u of list.slice().sort((a, b) => first(a) - first(b))) if (!kindAt.has(u.kind)) kindAt.set(u.kind, kindAt.size);
  const kindTall = new Map();
  for (const u of list) kindTall.set(u.kind, Math.max(kindTall.get(u.kind) ?? 0, tall(u)));
  const byKinds = (rank) => list.slice().sort((a, b) => rank(a.kind) - rank(b.kind) || kindAt.get(a.kind) - kindAt.get(b.kind) || first(a) - first(b));
  const orders = [byKinds((k) => kindAt.get(k)), byKinds((k) => -kindTall.get(k)), byKinds((k) => kindTall.get(k))];

  // 带子区（传送带、喷涂机）整块的外框
  let zx0 = Infinity, zx1 = -Infinity, zy0 = Infinity, zy1 = -Infinity;
  for (const b of zone) {
    const p = b.localOffset[0];
    const [hw, hh] = b.itemId === COATER ? (yawOf(b) % 180 ? [1.5, 0.5] : [0.5, 1.5]) : [0.5, 0.5];
    zx0 = Math.min(zx0, p.x - hw);
    zx1 = Math.max(zx1, p.x + hw);
    zy0 = Math.min(zy0, p.y - hh);
    zy1 = Math.max(zy1, p.y + hh);
  }
  const hasZone = zone.length > 0;
  // 接物流站：带子重新排在站周围（station.js），站并进带子区整块放
  const tried = hasZone && opt.station ? attachStations(B, zone, { ...opt.station, fold: opt.fold }) : null;
  const attached = tried?.added ? tried : null;
  const block = attached ? attached.box : { x0: zx0, x1: zx1, y0: zy0, y1: zy1 };
  if (attached) zone.push(...attached.added);
  const zw = hasZone ? block.x1 - block.x0 : 0;
  const zh = hasZone ? block.y1 - block.y0 : 0;
  // 不接站时带子区里长的链折成几列（foldPlan）：折多高和宽度一起挑；opt.fold === false 不折
  const folds = !attached && hasZone && opt.fold !== false ? foldPlan(zone) : null;

  // 试几种宽度，挑整张（连带子区）外框面积小、又接近 aspect 的（偏离 aspect 一倍按面积多 28% 算）
  const aspect = opt.aspect ?? 16 / 9;
  const total = list.reduce((a, u) => a + (u.frame.x1 - u.frame.x0) * (u.frame.y1 - u.frame.y0), 0);
  const widest = Math.max(...list.map((u) => u.frame.x1 - u.frame.x0));
  // 接了站的几种折法（station.js：中间产物带折不折、站两侧的长带折几条）同不接站的 folds 一起挑
  const options = attached?.options ?? folds?.options;
  // 只要大小（repackShape）：机器各块的面积和、最宽最高的一块、带子区（连站）的宽高（折了的最矮、最窄那种）
  if (opt.shapeOnly) {
    const zoneH = options ? Math.min(...options.map(([, , dh]) => dh)) : zh;
    const zoneW = attached ? Math.min(...options.map(([, dw]) => dw)) : zw;
    return { total, widest, tallest: Math.max(...list.map((u) => u.frame.y1 - u.frame.y0)), zw: zoneW, zh: zoneH, hasZone, machines: list.length };
  }
  const base = Math.sqrt(total * aspect);
  const lim = opt.limits ?? {};
  const limited = !!(lim.maxWidth || lim.maxHeight || lim.maxAspect);
  // w、h 是估的（机器那几行加带子区），出图时塔、分拣器还会多出一点：宽、长各留一格
  const fits = (w, h) => (!lim.maxWidth || w <= lim.maxWidth - 1 + EPS) && (!lim.maxHeight || h <= lim.maxHeight - 1 + EPS) && (!lim.maxAspect || Math.max(w / h, h / w) <= lim.maxAspect + EPS);
  // opt.fixed：{ order, W: [宽度…] } 照给的顺序、只在这几种宽度里挑（定点留空位、机器多的按网格快排时照默认那张的排法）
  let best = null;
  const byW = new Map(); // 每种（顺序、宽度）估分最好的：repack 再挑几种放好供电比
  const span = (lo, hi) => {
    const s = new Set();
    for (let k = lo; k <= hi; k += 0.05) s.add(Math.max(Math.ceil(widest), Math.round(base * k)));
    return s;
  };
  // 按「建设纬度」排、左栏没给长宽比上限的（宽、长上限只是那档纬度带的）：先照没上限时的那些宽度挑，有一种放法（带子区摞在上头、并排）
  // 一个都守不住、或者守得住里最好的是最宽（最窄）那种，再往两头试到有上限时的那些（摞在上头的都太高、只有并排的放得下时，再宽些摞在上头的常更省地）
  const zoneOnly = limited && !!opt.lat && !lim.maxAspect;
  const widths = limited && !zoneOnly ? span(0.3, 4) : span(0.5, 2);
  const ends = zoneOnly ? span(0.3, 4) : new Set();
  for (const w of widths) ends.delete(w);
  // 按「建设纬度」排的（opt.lat，图高封在那档的纬度带）：上面那些宽度都守不住时，再往宽里试到那条带一圈，窄带里少分几份
  const wider = new Set();
  if (opt.lat && lim.maxWidth) {
    for (let w = Math.round(base * 4); w < lim.maxWidth - 1; w = Math.ceil(w * 1.08)) wider.add(Math.max(Math.ceil(widest), w));
    wider.add(Math.max(Math.ceil(widest), lim.maxWidth - 1));
    for (const w of [...widths, ...ends]) wider.delete(w);
  }
  // opt.band：供电行（repack 的 planBands）：不用给卫星配电站让的块（熔炉、制造台、单层研究站）另排成供电行，到了规划的高度插进去
  const bandSet = opt.band ? new Set(list.filter((u) => !u.pad)) : null;
  const sides = opt.sides ?? (opt.lat && hasZone ? ['top', 'beside'] : ['top']);
  const sideBest = new Map(); // 每种放法守得住的里分最好的宽度
  // 增产剂带接不上时只改拖动、折带或接站，机器块和留空方案不变。同一次试排的重试只复用各顺序、宽度的机器高度（null 放不下）。
  const heights = retryHeights ?? (attached?.spray ? orders.map(() => new Map()) : null);
  const pack = (order, W, prefix) => {
    const seq = bandSet ? order.filter((u) => !bandSet.has(u)) : order;
    const band = bandSet ? { ...opt.band, units: order.filter((u) => bandSet.has(u)) } : null;
    return packShelves(seq, W, opt.sorterOverBody ?? true, opt.street ?? null, opt.holes ?? null, band, prefix);
  };
  const tryWidths = (list) => orders.forEach((order, oi) => {
    if (opt.fixed && oi !== opt.fixed.order) return;
    let previous; // 只在这轮的同一机器顺序内保留上一份排法，不跨重试共享建筑
    const prefix = {}; // 同一顺序内最多留一行，整张不能复用时才用
    for (const W of opt.fixed ? opt.fixed.W : list) {
      let top = heights?.[oi].get(W);
      let r;
      if (top === undefined) {
        // 全部宽度判断都和上次一样才复用，仍按当前 W 给每种带子区方案重新打分。
        if (previous && W >= previous.width && W + EPS < previous.nextEdge && 2 * W - EPS <= previous.bandStop) r = previous;
        else r = previous = pack(order, W, prefix);
        top = r?.top ?? null;
        heights?.[oi].set(W, top);
      }
      if (top === null) continue;
      // 带子区默认放上面，底边贴着机器、隔一格（别的边是画布上拖过去的）；折不折按分数挑，一样好时不折
      // 按「建设纬度」排的也试带子区（连站）和机器并排（beside，不转、放西边）：窄的纬度带里摞在上头太高、旁边一大片空着
      for (const side of sides)
        for (const [H, dw, dh] of options ?? [[null, zw, zh]]) {
          const w = side === 'right' ? W + (hasZone ? 1 + dh : 0) : side === 'beside' ? W + 1 + dw : Math.max(W, dw);
          // beside 出好以后常比估的高一行（供电），估的时候先加上，守得住上头那种时照旧放上头
          const h = side === 'right' ? Math.max(top, dw) : side === 'beside' ? Math.max(top, dh) + 1 : top + (hasZone ? 1 + dh : 0);
          const score = w * h * (1 + 0.4 * Math.abs(Math.log(w / h / aspect)));
          const fit = fits(w, h);
          // 按「建设纬度」排、哪种宽度都守不住时，挑超得最少的（高、宽超出上限的倍数小的），给外面照它估要少放多少
          const over = opt.lat && lim.maxHeight ? Math.max(h / (lim.maxHeight - 1), lim.maxWidth ? w / (lim.maxWidth - 1) : 0) : 0;
          const better = !best || (fit && !best.fit) || (fit === best.fit && (fit || !over ? score < best.score - 1e-9 : over < best.over - 1e-9 || (Math.abs(over - best.over) <= 1e-9 && score < best.score - 1e-9)));
          if (better) best = { score, W, r, side, w, h, fit, oi, H, over };
          if (fit && !(sideBest.get(side)?.score <= score)) sideBest.set(side, { score, W });
          const k = `${oi}:${W}`;
          const was = byW.get(k);
          if (!was || (fit && !was.fit) || (fit === was.fit && score < was.score - 1e-9)) byW.set(k, { oi, W, score, fit });
        }
    }
  });
  tryWidths(widths);
  const edge = (W) => W >= Math.max(...widths) || W <= Math.min(...widths);
  if (!opt.fixed && ends.size && sides.some((side) => !sideBest.has(side) || edge(sideBest.get(side).W))) tryWidths(ends);
  if (!opt.fixed && wider.size && !best?.fit) tryWidths(wider);
  if (!best) return null;
  const { side, W } = best;
  // 每轮都重建机器块，at 又以块对象为键。命中高度时只给胜出的宽度重排一次，拿到本轮的位置和空位。
  const r = best.r ?? pack(orders[best.oi], W);
  if (attached) Object.assign(block, attached.lay(best.H));
  if (folds && best.H < folds.top) {
    layFold(folds, best.H);
    [zx0, zx1, zy0, zy1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const b of zone) {
      const p = b.localOffset[0];
      [zx0, zx1, zy0, zy1] = [Math.min(zx0, p.x - 0.5), Math.max(zx1, p.x + 0.5), Math.min(zy0, p.y - 0.5), Math.max(zy1, p.y + 0.5)];
    }
    Object.assign(block, { x0: zx0, x1: zx1, y0: zy0, y1: zy1 });
  }

  // 挪位置：每块按它的平移；带子区整块先顺时针转 k 个 90°（朝向跟着转）再平移。DSQ 给带子、塔写的两个端点是同一个对象，只挪一次
  const moved = (b, k, tx, ty) => {
    for (const p of new Set(b.localOffset)) {
      const [x, y] = quarter(k, [p.x, p.y]);
      p.x = x + tx;
      p.y = y + ty;
    }
    if (k) b.yaw = b.yaw.map((a) => (((a + 90 * k) % 360) + 360) % 360);
  };
  const m = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity }; // 机器（连贴着的分拣器）的外框
  for (const u of list) {
    const [tx, ty] = r.at.get(u);
    for (const b of u.members) moved(b, 0, tx, ty);
    m.x0 = Math.min(m.x0, u.frame.x0 + tx);
    m.x1 = Math.max(m.x1, u.frame.x1 + tx);
    m.y0 = Math.min(m.y0, u.frame.y0 + ty);
    m.y1 = Math.max(m.y1, u.frame.y1 + ty);
  }
  // 带子区围着机器那一圈放（perimeter.js），沿边挪的格数超出范围的收回来。带子区的口（带头带尾有标签的那节）在原来的上头、往外接：
  // 带子区、两边各一格和口外那一条不放电力塔；贴着机器那一格放得，带子区靠里几排的喷涂机要从那儿供电。接了站的没有敞着的口，不用让
  let keepOut = () => false;
  let zoneAt = null;
  if (hasZone) {
    const want = SIDES.includes(opt.zoneAt?.side) || opt.zoneAt?.side === 'beside' ? opt.zoneAt : { side, offset: 0 };
    const [lo, hi] = offsetRange(block, m, want.side);
    const offset = Math.min(hi, Math.max(lo, Math.round(Number(want.offset) || 0)));
    const p = placeZone(block, m, want.side, offset);
    for (const b of zone) moved(b, p.k, p.tx, p.ty);
    if (attached) {
      // 各块照拖的挪：先算挪过以后的外框、站心，放得下（partsFit）才挪
      const boxOf = (members, [dx, dy]) => {
        const r = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
        for (const b of members) {
          const q = b.localOffset[0];
          const h = b.itemId === STATION ? 3.5 : 0.5;
          r.x0 = Math.min(r.x0, q.x + dx - h);
          r.x1 = Math.max(r.x1, q.x + dx + h);
          r.y0 = Math.min(r.y0, q.y + dy - h);
          r.y1 = Math.max(r.y1, q.y + dy + h);
        }
        return r;
      };
      const want = attached.parts.map((_, i) => (opt.partShift?.[i] ?? [0, 0]).map((v) => Math.round(Number(v) || 0)));
      const at = (part, d) => ({ box: boxOf(part.members, d), center: part.kind === 'station' ? [part.members[0].localOffset[0].x + d[0], part.members[0].localOffset[0].y + d[1]] : null });
      const fits = (ds) => {
        const ps = attached.parts.map((part, i) => at(part, ds[i]));
        return partsFit(ps.map((q) => q.box), ps.map((q) => q.center), m, SPAN);
      };
      const moved0 = want.some(([dx, dy]) => dx || dy);
      const ok = !moved0 || fits(want);
      const ds = ok ? want : want.map(() => [0, 0]);
      attached.parts.forEach((part, i) => {
        const [dx, dy] = ds[i];
        if (dx || dy) for (const b of part.members) moved(b, 0, dx, dy);
        part.shift = ds[i];
      });
      attached.shiftRejected = (moved0 && !ok) || !!opt.rejected;
      // 位置都定下来了：拉增产剂带。走不到每台喷涂机：拖过的照默认位置出，折过带子的照不折的出，都不行就不接站
      if (attached.spray && !linkSpray(B, attached.spray, { belt: opt.station.belt })) {
        const retry = ds.some(([dx, dy]) => dx || dy) ? { partShift: undefined, rejected: true } : best.H ? { fold: false } : { station: null, skipped: 'spray' };
        return repackOnce(buildings, { ...opt, ...retry }, heights, copy);
      }
    } else
      keepOut = (x, y) => {
        const [lx, ly] = quarter(-p.k, [x - p.tx, y - p.ty]);
        return lx >= zx0 - 1 && lx <= zx1 + 1 && ly >= zy0;
      };
    const stationCenters = attached && attached.parts.filter((q) => q.kind === 'station').map((q, i) => {
      const s = attached.stations[i];
      const [dx, dy] = q.shift ?? [0, 0];
      return { ...s, x: s.x + dx, y: s.y + dy };
    });
    zoneAt = { side: want.side, offset, zone: block, machines: m, box: p.box, stations: stationCenters || null, stationSkip: opt.skipped ?? (opt.station && !attached ? (tried?.skip ?? 'other') : null), span: SPAN, shiftRejected: !!attached?.shiftRejected, limitMiss: limited && !best.fit, est: { w: best.w, h: best.h } };
  }

  // 新的建筑表：DSQ 的电力感应塔不要了，重新编号
  const kept = B.filter((b) => b.itemId !== TOWER && !b.dropped);
  const towerTemplate = B.find((b) => b.itemId === TOWER);
  const newIndex = new Map(kept.map((b, i) => [b.index, i]));
  for (const b of kept) {
    b.index = newIndex.get(b.index);
    if (b.inputObjIdx >= 0) b.inputObjIdx = newIndex.get(b.inputObjIdx) ?? -1;
    if (b.outputObjIdx >= 0) b.outputObjIdx = newIndex.get(b.outputObjIdx) ?? -1;
  }
  const type = opt.power === 'substation' ? 'substation' : 'tesla';
  const keyOf = new Map(list.flatMap((u) => u.members.map((b) => [b, u.key])));
  let towers = [], uncovered = 0, missed = [];
  if (opt.power) { // 不配电：一座塔都不放（power 为空时别当成 tesla，见 repack 入口）
    // 规划好的位置先放：整体规划那一路的定点空位（中心）、供电行第一行的空位（骑在两行之间：往上多占了 1 格的在身子中心往上 2 格，不然 1 格）
    // 和 opt.seeds（planSites 挑的空地）；按网格留的、原来定点两路的空位不算（照旧全交给贪心）
    const seeds = [...r.holesAt.filter((h) => (h.kind === 'band' && h.row === 1) || (h.kind === 'before' && opt.holes?.align)).map((h) => [h.x, h.cy + (h.row ? (h.tall ? 2 : 1) : 0)]), ...(opt.seeds ?? [])];
    ({ at: towers, uncovered, missed } = placeTowers(kept, keepOut, type, geoOf(opt), keyOf, seeds));
    const template = towerTemplate ?? { areaIndex: 0, yaw: [0, 0], itemId: TOWER, modelIndex: 44, outputObjIdx: -1, inputObjIdx: -1, outputToSlot: 0, inputFromSlot: 0, outputFromSlot: 0, inputToSlot: 0, outputOffset: 0, inputOffset: 0, recipeId: 0, filterId: 0, parameters: null }; // 参数写 null（同 DSQ 的建筑模板；{} 编蓝图码时会被当成数组）
    for (const [x, y] of towers) {
      const t = structuredClone(template);
      t.index = kept.length;
      t.localOffset = [{ x, y, z: 0 }, { x, y, z: 0 }];
      t.inputObjIdx = -1;
      t.outputObjIdx = -1;
      // 卫星配电站：电力感应塔的模板换物品和模型编号（同 emit/blueprint.js）
      if (type === 'substation') Object.assign(t, { itemId: POWER.substation.itemId, modelIndex: POWER.substation.model, parameters: null });
      kept.push(t);
    }
  }
  // 各块（接了站时）：重新编号以后的建筑、外框、站心，给页面拖
  if (attached)
    zoneAt.parts = attached.parts.map((part) => {
      const r = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
      for (const b of part.members) {
        const q = b.localOffset[0];
        const h = b.itemId === STATION ? 3.5 : 0.5;
        r.x0 = Math.min(r.x0, q.x - h);
        r.x1 = Math.max(r.x1, q.x + h);
        r.y0 = Math.min(r.y0, q.y - h);
        r.y1 = Math.max(r.y1, q.y + h);
      }
      const c = part.kind === 'station' ? [part.members[0].localOffset[0].x, part.members[0].localOffset[0].y] : null;
      return { kind: part.kind, members: part.members.map((b) => b.index), box: r, center: c, shift: part.shift };
    });
  // 每块排好的外框、要让几格、身子（第一台机器的碰撞框）的中心和高
  const spots = list.map((u) => {
    const [tx, ty] = r.at.get(u);
    return { key: u.key, x0: u.frame.x0 + tx, x1: u.frame.x1 + tx, y0: u.frame.y0 + ty, y1: u.frame.y1 + ty, pad: u.pad, bx: u.bodies[0].x + tx, by: u.bodies[0].y + ty, bh: u.bodies[0].h };
  });
  const alts = [...byW.values()].sort((a, b) => b.fit - a.fit || a.score - b.score);
  return { buildings: kept, towers: towers.length, uncovered, missed, spots, fixed: { order: best.oi, W }, alts, zone: zoneAt, keepOut };
}

const KIND = { 2302: 'smelter', 2315: 'smelter', 2319: 'smelter', 2303: 'assembler', 2304: 'assembler', 2305: 'assembler', 2318: 'assembler', 2309: 'chemical', 2317: 'chemical', 2308: 'refinery', 2310: 'collider', 2901: 'lab', 2902: 'lab' };
/** 放供电的前提（placeTowers、planSites 共用）：要供电的点（和块的编号）、free(x, y) 这个位置放不放得下一座（不压带子、分拣器、喷涂机，离工厂、站照规矩让开，不进 keepOut）、候选范围、整张（供电以外）的外框 */
function siteChecker(B, keepOut, type, wide, keyOf = new Map()) {
  const id = POWER[type].itemId;
  const { cover, link } = powerReach(type);
  const bodies = B.filter((b) => MACHINES.has(b.itemId) && b.localOffset[0].z <= 0.01).map((b) => bodyOf(b, wide));
  const stations = B.filter((b) => b.itemId === STATION).map((b) => b.localOffset[0]);
  for (const c of stations) bodies.push({ x: c.x, y: c.y, w: 7, h: 7 });
  // 卫星配电站离工厂还要再让开的（工厂自己朝向的左右下上，转到蓝图里）
  const padded = [];
  if (id === 2212)
    for (const b of B) {
      if (!MACHINES.has(b.itemId) || b.localOffset[0].z > 0.01) continue;
      const p = b.localOffset[0];
      const stacked = KIND[b.itemId] === 'lab' && B.some((u) => u !== b && MACHINES.has(u.itemId) && u.localOffset[0].z > 0.01 && Math.abs(u.localOffset[0].x - p.x) < 0.01 && Math.abs(u.localOffset[0].y - p.y) < 0.01);
      const m = substationPad({ kind: KIND[b.itemId], levels: stacked ? 2 : 1 }).margin ?? { left: 0, right: 0, below: 0, above: 0 };
      const r = padByYaw(bodyOf(b, wide), yawOf(b), m); // 间隔按工厂朝向转（rules/power.js）
      // 叠层研究站东西两边再让 1.5 格：配电站的顶盘（5.49 格见方、离地 6~7 m，game-rules 第 35 条）在赤道上离研究站只空 0.03 格，
      // 离开赤道东西向的格子变窄就压上（推断；用户 2026/12/05 实测研究站正西 5 格的配电站撞了）。中心东西隔 7 格时窄到 LAT_MIN 也不碰
      if (stacked) {
        r.x0 -= 1.5;
        r.x1 += 1.5;
      }
      padded.push(r);
    }
  const taken = new Set();
  for (const b of B) {
    if (BELTS.has(b.itemId) || b.itemId === COATER) taken.add(bucketKey(Math.round(b.localOffset[0].x), Math.round(b.localOffset[0].y)));
    if (SORTERS.has(b.itemId)) {
      const [p0, p1] = b.localOffset;
      for (let y = Math.round(Math.min(p0.y, p1.y)); y <= Math.round(Math.max(p0.y, p1.y)); y++) for (let x = Math.round(Math.min(p0.x, p1.x)); x <= Math.round(Math.max(p0.x, p1.x)); x++) taken.add(bucketKey(x, y));
    }
  }
  const targets = [];
  const owner = [];
  for (const b of B) {
    if (MACHINES.has(b.itemId) || b.itemId === COATER || b.itemId === STATION || SORTERS.has(b.itemId)) {
      targets.push(b.localOffset[0]);
      owner.push(keyOf.get(b) ?? null);
    }
  }
  // 候选位置：要供电的点和工厂、站的框再往外 pad 格（只按中心算时，最上面一排化工厂框上面空着的那行进不了候选）
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of targets) {
    x0 = Math.min(x0, p.x);
    x1 = Math.max(x1, p.x);
    y0 = Math.min(y0, p.y);
    y1 = Math.max(y1, p.y);
  }
  for (const b of bodies) {
    x0 = Math.min(x0, b.x - b.w / 2);
    x1 = Math.max(x1, b.x + b.w / 2);
    y0 = Math.min(y0, b.y - b.h / 2);
    y1 = Math.max(y1, b.y + b.h / 2);
  }
  // 按「建设纬度」排时（wide 是 { ew }）：东西向压到那档最窄的格，供电设施的建造盒不碰工厂、站的（emit/latitude.js）
  const hit = wide?.ew ? latProbe(B, wide.ew) : null;
  // 候选遍历整张图。按列只查可能挡住这一列的机器，仍按原框和方向逐个判；便宜的检查先做。
  const columns = new Map();
  const sub = id === 2212;
  for (const b of sub ? padded : bodies) {
    const lo = sub ? b.x0 - 1.5 : b.x - b.w / 2 - 0.25;
    const hi = sub ? b.x1 + 1.5 : b.x + b.w / 2 + 0.25;
    for (let x = Math.floor(lo); x <= Math.ceil(hi); x++)
      (columns.get(x) ?? columns.set(x, []).get(x)).push(b);
  }
  const cells = powerCells(id, 0, 0);
  const free = (x, y) => {
    if (keepOut(x, y)) return false;
    // taken 里的坐标都是整数。带小数的种子位置不能直接用整数键。
    for (const d of cells) {
      const cx = x + d[0], cy = y + d[1];
      if (Number.isInteger(cx) && Number.isInteger(cy) && taken.has(bucketKey(cx, cy))) return false;
    }
    const column = columns.get(Math.floor(x));
    if (sub) {
      for (const c of stations) {
        const dx = Math.abs(c.x - x), dy = Math.abs(c.y - y);
        if ((dx <= STATION_CLEAR + 1 && dy <= STATION_CLEAR + 1) || (dx <= STATION_EW.x + 1 && dy <= STATION_EW.y + 1)) return false;
      }
      if (column) for (const r of column) if (x - 1.5 < r.x1 - EPS && r.x0 < x + 1.5 - EPS && y - 1.5 < r.y1 - EPS && r.y0 < y + 1.5 - EPS) return false;
    } else if (column) {
      for (const b of column) if (Math.abs(b.x - x) < b.w / 2 + 0.25 - EPS && Math.abs(b.y - y) < b.h / 2 + 0.25 - EPS) return false;
    }
    return !hit?.(id, x, y);
  };
  const half = id === 2212 ? 1.5 : 0.5;
  const box = footprint(B, wide);
  // 两根电线杆之间 3.5 m 按的格宽（gamedata.js 的 poleApart）：按「建设纬度」排时那档最窄的格；老的高纬度展开按 LAT_MIN；都没有照赤道
  const pk = wide?.ew ? [wide.ew, 1] : wide === true ? [LAT_MIN, 1] : null;
  return { id, cover, link, ex: wide?.pex ?? 1, half, targets, owner, free, range: { x0, x1, y0, y1 }, box, pk };
}
/**
 * 供电（type：tesla 电力感应塔 / substation 卫星配电站，POWER）：覆盖每台工厂（中心）、每根分拣器（取料那头，game-rules 第 33 条）、每台喷涂机、
 * 每座物流站。电力感应塔（0.48 格见方）不碰工厂的框、站身；卫星配电站 3×3，离工厂照 substationPad 再让开，格子不进物流站身外那圈（9×9）
 * 和站心东西两边窄了会撞的那截（同规划器、独立检查的 STATION_CLEAR、STATION_EW，game-rules 第 17、19、39 条）。都不压带子、分拣器经过的格子、喷涂机，不进 keepOut，彼此照 powerApart 隔开。
 * 贪心：先只在整张（供电以外）的外框里挑，每次挑能新覆盖最多的格子；框里够不着的才往外放（挑外框撑得最少的）；最后连不成一张网的补中继。
 * keyOf：建筑 → 块的编号（missed 里记，定点留空位用）；seeds：规划好的位置（planSites），放得下的先放上，剩下的再贪心
 */
function placeTowers(B, keepOut, type = 'tesla', wide = false, keyOf = new Map(), seeds = []) {
  const { id, cover, link, ex, half, targets, owner, free, range: { x0, x1, y0, y1 }, box, pk } = siteChecker(B, keepOut, type, wide, keyOf);
  const d2 = (p, q) => (ex * (p[0] - q[0])) ** 2 + (p[1] - q[1]) ** 2; // 覆盖、连接东西向乘 ex（按纬度区排时，siteChecker）
  const cands = [];
  const pad = id === 2212 ? 3 : 1;
  for (let x = Math.floor(x0) - pad; x <= Math.ceil(x1) + pad; x++) for (let y = Math.floor(y0) - pad; y <= Math.ceil(y1) + pad; y++) if (free(x, y)) cands.push([x, y]);
  const chosen = [];
  const ok = ([x, y]) => chosen.every(([a, b]) => powerApart(id, id, a - x, b - y, pk));
  // 整张（供电以外）的外框：整个落在框里的供电不撑大外框，先只在框里挑；框里的都够不着了才往外放，挑撑大的面积 ÷ 新覆盖的最少的
  const inBox = ([x, y]) => x - half >= box.x0 - EPS && x + half <= box.x1 + EPS && y - half >= box.y0 - EPS && y + half <= box.y1 + EPS;
  const growOf = (r, [x, y]) => (Math.max(r.x1, x + half) - Math.min(r.x0, x - half)) * (Math.max(r.y1, y + half) - Math.min(r.y0, y - half)) - (r.x1 - r.x0) * (r.y1 - r.y0);
  // 贪心：每次挑新覆盖最多的（一样多挑 cands 里排前的）。要供电的点按 cover 见方分桶，每个候选只数周围几桶；
  // 覆盖数只减不增，候选按上一次数的放进堆里，取出来重数一遍还排在最前才算挑中（和挨个数一遍挑出来的一样）
  const S = Math.ceil(cover);
  const buckets = new Map();
  targets.forEach((p, i) => {
    const k = bucketKey(Math.floor(p.x / S), Math.floor(p.y / S));
    (buckets.get(k) ?? buckets.set(k, []).get(k)).push(i);
  });
  const alive = new Uint8Array(targets.length).fill(1);
  let left = targets.length;
  const within = ([x, y], fn) => {
    for (let i = Math.floor((x - cover) / S); i <= Math.floor((x + cover) / S); i++)
      for (let j = Math.floor((y - cover) / S); j <= Math.floor((y + cover) / S); j++)
        for (const t of buckets.get(bucketKey(i, j)) ?? []) if (alive[t] && (ex * (targets[t].x - x)) ** 2 + (targets[t].y - y) ** 2 <= cover * cover) fn(t);
  };
  const gain = (c) => {
    let n = 0;
    within(c, () => n++);
    return n;
  };
  const heap = new Heap((a, b) => b.n - a.n || a.i - b.i);
  cands.forEach((c, i) => {
    const n = gain(c);
    if (n) heap.push({ n, i });
  });
  const take = (c) => {
    chosen.push(c);
    within(c, (t) => {
      alive[t] = 0;
      left--;
    });
    expand(box, c);
  };
  const expand = (r, [x, y]) => Object.assign(r, { x0: Math.min(r.x0, x - half), x1: Math.max(r.x1, x + half), y0: Math.min(r.y0, y - half), y1: Math.max(r.y1, y + half) });
  // 规划好的位置（planSites）先放：排好以后还放得下、彼此隔得够的
  for (const c of seeds) if (left && free(c[0], c[1]) && ok(c) && gain(c)) take(c);
  const later = []; // 框外的候选
  while (left && heap.size) {
    const top = heap.pop();
    const c = cands[top.i];
    if (!ok(c)) continue; // 离挑中的太近：以后也放不了
    if (!inBox(c)) {
      later.push(top.i);
      continue;
    }
    top.n = gain(c);
    if (!top.n) continue;
    if (heap.size && heap.before(heap.peek(), top)) {
      heap.push(top);
      continue;
    }
    take(c);
  }
  const missed = targets.flatMap((p, t) => (alive[t] ? [[p.x, p.y, owner[t]]] : [])); // 框里够不着的（定点留空位照它们留）
  // 框里的都够不着了：往外放，几种放法挑外框最小的（都够不着全部时挑剩得少的）：只往一边撑（下、上、左、右），撑得最浅的那一档；
  // 或者一座一座挑「撑大的面积 ÷ 新覆盖的」最少的（撑大以后进了框的不算撑大）
  if (left) {
    // 框内选完以后，所有框外方案从同一批缺电目标出发。每个候选只查一次覆盖范围。
    // 固定塔的间距检查也只做一次；保留原候选顺序和全部深度档位，避免改变同分选择。
    const reach = new Uint8Array(targets.length);
    const covered = new Map(), byTarget = new Map();
    const gains = new Int32Array(cands.length);
    for (const i of later) {
      const ts = [];
      within(cands[i], (t) => {
        reach[t] = 1;
        ts.push(t);
      });
      if (!ts.length || !ok(cands[i])) continue;
      covered.set(i, ts);
      gains[i] = ts.length;
      for (const t of ts) (byTarget.get(t) ?? byTarget.set(t, []).get(t)).push(i);
    }
    const sim = (pool, ratio) => {
      const al = alive.slice();
      const bx = { ...box };
      const picks = [];
      let lf = left;
      const counts = gains.slice();
      while (lf) {
        let best = null;
        for (const i of pool) {
          const n = counts[i];
          if (!n) continue;
          const c = cands[i];
          if (!picks.every(([a, b]) => powerApart(id, id, a - c[0], b - c[1], pk))) continue;
          const key = ratio ? growOf(bx, c) / n : -n;
          if (!best || key < best.key - EPS || (key <= best.key + EPS && (n > best.n || (n === best.n && i < best.i)))) best = { key, n, i };
        }
        if (!best) break;
        const c = cands[best.i];
        picks.push(c);
        for (const t of covered.get(best.i)) if (al[t]) {
          al[t] = 0;
          lf--;
          for (const i of byTarget.get(t)) counts[i]--;
        }
        expand(bx, c);
      }
      return { picks, left: lf, area: (bx.x1 - bx.x0) * (bx.y1 - bx.y0) };
    };
    const options = [sim(later, true)];
    // 只往一边撑：每个够不着的都有框外的候选够得着才试
    if (targets.every((_, t) => !alive[t] || reach[t]))
      for (const side of ['bottom', 'top', 'left', 'right']) {
        const depth = (c) => ({ bottom: box.y0 - (c[1] - half), top: c[1] + half - box.y1, left: box.x0 - (c[0] - half), right: c[0] + half - box.x1 })[side];
        const along = side === 'bottom' || side === 'top' ? (c) => c[0] - half >= box.x0 - EPS && c[0] + half <= box.x1 + EPS : (c) => c[1] - half >= box.y0 - EPS && c[1] + half <= box.y1 + EPS;
        const pool = later.filter((i) => along(cands[i]) && depth(cands[i]) > EPS);
        for (const d of [...new Set(pool.map((i) => Math.round(depth(cands[i]) * 2) / 2))].sort((a, b) => a - b)) {
          const r = sim(pool.filter((i) => depth(cands[i]) <= d + EPS), false);
          if (!r.left) {
            options.push(r);
            break;
          }
        }
      }
    const best = options.reduce((a, b) => (b.left < a.left || (b.left === a.left && b.area < a.area - EPS) ? b : a));
    for (const c of best.picks) take(c);
  }
  // 连成一张网：两群之间离得超过连接距离的，在最近的两座之间补中继（框里有就放框里）
  for (let guard = 0; guard < 50; guard++) {
    const seen = new Set([0]);
    for (const st = [0]; st.length; ) {
      const a = chosen[st.pop()];
      chosen.forEach((b, j) => {
        if (!seen.has(j) && d2(a, b) <= link * link) {
          seen.add(j);
          st.push(j);
        }
      });
    }
    if (seen.size >= chosen.length) break;
    let bestPair = null;
    for (const i of seen) for (let j = 0; j < chosen.length; j++) {
      if (seen.has(j)) continue;
      const d = d2(chosen[i], chosen[j]);
      if (!bestPair || d < bestPair.d) bestPair = { i, j, d };
    }
    const [a, b] = [chosen[bestPair.i], chosen[bestPair.j]];
    const near = (p) => (p[0] - (a[0] + b[0]) / 2) ** 2 + (p[1] - (a[1] + b[1]) / 2) ** 2;
    const both = (p) => d2(p, a) <= link * link && d2(p, b) <= link * link;
    const mid = cands.filter((p) => ok(p) && inBox(p) && both(p)).sort((p, q) => near(p) - near(q))[0] ?? cands.filter(ok).sort((p, q) => near(p) - near(q))[0];
    if (!mid) break;
    chosen.push(mid);
    expand(box, mid);
  }
  return { at: chosen, uncovered: left, missed };
}

/** 二叉堆：before(a, b) 为负时 a 排在前头 */
class Heap {
  constructor(cmp) {
    this.cmp = cmp;
    this.a = [];
  }
  get size() {
    return this.a.length;
  }
  before(x, y) {
    return this.cmp(x, y) < 0;
  }
  peek() {
    return this.a[0];
  }
  push(v) {
    const a = this.a;
    a.push(v);
    for (let i = a.length - 1; i > 0; ) {
      const p = (i - 1) >> 1;
      if (!this.before(a[i], a[p])) break;
      [a[i], a[p]] = [a[p], a[i]];
      i = p;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      for (let i = 0; ; ) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && this.before(a[l], a[m])) m = l;
        if (r < a.length && this.before(a[r], a[m])) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        i = m;
      }
    }
    return top;
  }
}
