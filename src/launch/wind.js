// 风电阵列（消耗页）：风力涡轮机（2203，模型 53）错开排一片，按要多少 MW 铺台数。不用带子、物流站，不走排产线的搜索。
//
// 风机之间中心距不小于 10.5 m（游戏贴蓝图、手放都查：BuildTool_BlueprintPaste / BuildTool_Click 里 windForcedPower 的两座距离平方 < 110.25
//   报「风力涡轮机距离太近」，game-rules 第 56 条），即 8.356 格；东西向格子离开赤道变窄，按「建设纬度」那一片最窄的格算：
//   一排里东西隔 dx 格，相邻两排南北隔 dy、东西错开 ⌊dx/2⌋，横着、斜着都够 10.5 m（再留 0.01 格），挑 dx × dy 最小的整数组合。
//   用户蓝图库里的「赤道100风力涡轮机」就是东西隔 10、南北隔 7、错开 5。
// 建造盒 2.35 × 2.59 格（中心偏西 0.24，out/colliders 模型 53），比间距小得多，不会撞。
// 发电：每台 300 kW × 星球的风能利用率（游戏代码 PowerGeneratorComponent.EnergyCap_Wind = 风能 × genEnergyPerTick），昼夜、位置都不变。
// 风机自己是电线杆（连接 16.5 m、覆盖 7.7 m），隔 10.5 m 连成一张网，挨着你的电网贴上就接上。
import { toStr, fromStr } from '../vendor/codec/parser.js';
import { GAME_VERSION, CELL_M } from '../gamedata.js';
import { MOST_ROWS } from '../emit/tall.js';
import { fits, zoneOpt, zoneNote } from './common.js';
import { WIND_MW } from './specs.js';

const WIND = 2203;
const WIND_MODEL = 53;
export { WIND_MW }; // 每台多少 MW，数在 specs.js（网页后台一开就要）
/** 两台风机中心距下限（格）：10.5 m */
export const WIND_GAP = 10.5 / CELL_M;
const LINK = 16.5 / CELL_M;
const BODY = { x: -0.2387, hx: 1.1738, hy: 1.2932 }; // 建造盒（朝向 0，格）

/** 这片纬度（最窄格宽 ew）下的间距：{ dx, dy, sx 错开几格 }，挑 dx × dy 最小的；most 南北最多隔几格（没有这样的回 null） */
export function windPitch(ew, most = Infinity) {
  let best = null;
  const min = WIND_GAP + 0.01;
  for (let dx = Math.ceil(min / ew); dx <= Math.ceil(min / ew) + 4; dx++) {
    const sx = Math.floor(dx / 2);
    const lat = Math.min(sx, dx - sx) * ew;
    const dy = Math.max(Math.ceil(min / 2), Math.ceil(Math.sqrt(Math.max(0, min * min - lat * lat)) - 1e-9));
    if (dy <= most && (!best || dx * dy < best.dx * best.dy)) best = { dx, dy, sx };
  }
  return best;
}

/** n 台排 rows 排、每排最多 m 台（偶数排往东错开 sx）的外框和位置 */
function grid(n, rows, m, p, ew) {
  const pos = [];
  for (let r = 0; r < rows && pos.length < n; r++) for (let k = 0; k < m && pos.length < n; k++) pos.push({ x: p.dx * k + (r % 2 ? p.sx : 0), y: p.dy * r });
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of pos) {
    x0 = Math.min(x0, Math.floor(q.x + (BODY.x - BODY.hx) / ew));
    x1 = Math.max(x1, Math.ceil(q.x + (BODY.x + BODY.hx) / ew));
    y0 = Math.min(y0, Math.floor(q.y - BODY.hy));
    y1 = Math.max(y1, Math.ceil(q.y + BODY.hy));
  }
  return { pos, width: x1 - x0 + 1, height: y1 - y0 + 1, x0, y0 };
}

/** 给定的排法 { cols, rows }：放得进就返回 { rows, m }，放不进报错 */
function windShape(shape, p, z, o) {
  const cols = Math.floor(Number(shape.cols));
  const rows = Math.floor(Number(shape.rows));
  if (!(cols >= 1 && rows >= 1)) throw new Error('排法要给每排几台、几排（都至少 1）。');
  const g = grid(cols * rows, rows, cols, p, z.ew);
  if (g.width > o.maxWidth || g.height > o.maxHeight) throw new Error(`${cols}×${rows} 台风力涡轮机放不进「建设纬度」${z.name}：图 ${g.width}×${g.height} 格，最多 ${o.maxWidth}×${o.maxHeight}。`);
  return { rows, m: cols };
}

/**
 * 风电阵列。mw 要多少 MW；wind 星球的风能利用率（1 = 100%）；zone 建设纬度；maxWidth / maxHeight / maxAspect 上限。
 * 挑排数、每排台数：装得下 n 台、在上限以内、外接 16:9 框最小的；一张放不下就分几份粘贴，返回其中一份。
 * 给了 grid = { cols, rows } 就不看 mw：正好每排 cols 台、rows 排（照样错开排），放不进那片纬度带（和宽高上限）就报错。
 */
export function windArray(mw, { wind = 1, early = false, zone = 'equator', maxWidth = null, maxHeight = null, maxAspect = null, title, grid: shape = null } = {}) {
  const W = Number(wind) > 0 ? Number(wind) : 1;
  const z = zoneOpt(zone);
  const o = { maxWidth: Math.min(maxWidth ?? Infinity, z.cells), maxHeight: Math.min(maxHeight ?? Infinity, z.rows), maxAspect };
  let p = windPitch(z.ew);
  // 自己填的排数多、照最省地的间距高过 161 行：南北收一格、东西放宽，还能一张贴下
  const tall = (q) => grid(shape.rows, shape.rows, 1, q, z.ew).height > MOST_ROWS;
  if (shape?.rows >= 1 && tall(p)) {
    const q = windPitch(z.ew, p.dy - 1);
    if (q && !tall(q)) p = q;
  }
  const per = WIND_MW * W;
  const fixed = shape ? windShape(shape, p, z, o) : null;
  const need = fixed ? fixed.rows * fixed.m : Math.max(1, Math.ceil(mw / per - 1e-9));
  const sizeFor = (n) => {
    if (fixed) return fixed;
    let best = null;
    for (let rows = 1; rows <= n; rows++) {
      const m = Math.ceil(n / rows);
      const g = grid(n, rows, m, p, z.ew);
      if (g.height > o.maxHeight) break;
      if (!fits(g, o)) continue;
      const box = Math.max(g.width / 16, g.height / 9);
      if (!best || box < best.box - 1e-9) best = { rows, m, box };
    }
    return best;
  };
  let copies = 1;
  let n = need;
  let size = sizeFor(n);
  while (!size && n > 1) {
    copies++;
    n = Math.ceil(need / copies);
    size = sizeFor(n);
  }
  if (!size) throw new Error(`风电阵列在「建设纬度」${z.name}放不下一台风力涡轮机。`);
  const g = grid(n, size.rows, size.m, p, z.ew);
  const B = g.pos.map((q, i) => ({
    index: i, areaIndex: 0,
    localOffset: [{ x: q.x - g.x0, y: q.y - g.y0, z: 0 }, { x: q.x - g.x0, y: q.y - g.y0, z: 0 }],
    yaw: [0, 0], tilt: 0, pitch: 0, tilt2: 0, pitch2: 0,
    itemId: WIND, modelIndex: WIND_MODEL,
    outputObjIdx: -1, inputObjIdx: -1, outputToSlot: 0, inputFromSlot: 0, outputFromSlot: 0, inputToSlot: 0, outputOffset: 0, inputOffset: 0,
    recipeId: 0, filterId: 0, parameters: null,
  }));
  const { width, height } = g;
  const total = n * per;
  const shown = early && total < 1 ? +total.toPrecision(3) : +total.toFixed(1);
  const bp = {
    header: {
      layout: 10,
      icons: [WIND, 0, 0, 0, 0],
      time: new Date(),
      gameVersion: GAME_VERSION,
      shortDesc: title ?? `风电阵列 ${shown} MW`,
      desc: `${width}×${height} 格；风力涡轮机 ${n} 台，风能 ${Math.round(W * 100)}% 时 ${shown} MW。dsp-handcraft 生成`,
    },
    version: 2,
    cursorOffset: { x: Math.floor(width / 2), y: Math.floor(height / 2) },
    cursorTargetArea: 0,
    dragBoxSize: { x: width, y: height },
    primaryAreaIdx: 0,
    areas: [{ index: 0, parentIndex: -1, tropicAnchor: 0, areaSegments: 200, anchorLocalOffset: { x: 0, y: 0 }, size: { x: width, y: height } }],
    buildings: B,
  };
  const notes = [
    `每台风力涡轮机 300 kW × 星球的风能利用率（这里按 ${Math.round(W * 100)}%，星图里行星信息上写着），${n} 台约 ${shown} MW，昼夜都一样。`,
    `游戏规定两台风机中心距不小于 10.5 m：一排里东西隔 ${p.dx} 格，相邻两排南北隔 ${p.dy} 格、错开 ${p.sx} 格。`,
    zoneNote('风力涡轮机', p.dx, height, z),
    '没放电力感应塔：风机自己就是电线杆，彼此连成一张网，挨着你的电网贴上就接上。',
  ];
  if (copies > 1) notes.unshift(`要 ${need} 台，一张放不下（「建设纬度」${z.name}的纬度带 ${z.rows} 行、一圈 ${z.cells} 格），分 ${copies} 份粘贴，每份 ${n} 台。`);
  const legend = '图中是风力涡轮机（先画成方块），错开排，没有带子、物流站。';
  return { str: toStr(bp), bp, width, height, units: n, need, copies, per, mw: total, wind: W, pitch: p, rows: size.rows, m: size.m, notes, legend, narrow: z.ew, zone: z.key, spray: 0, proPerMin: 0, power: '', station: null, sorter: 2013 };
}

/**
 * 风电阵列的独立检查：只读蓝图字符串。只有风力涡轮机（全息信标不算）；都在外框里；
 * 任两台中心距按 narrow（这一片最窄的格宽）折成米不小于 10.5 m（东西向格子越窄越近，所以按最窄的查）；按赤道的格算连得成一张网（连接 16.5 m）。
 */
export function checkWindArray(str, { narrow = 0.829 } = {}) {
  const bp = fromStr(str.trim());
  const errors = [];
  const err = (m) => errors.length < 100 && errors.push(m);
  const B = bp.buildings.filter((b) => b.itemId !== 2401);
  const other = B.filter((b) => b.itemId !== WIND);
  if (other.length) err(`有 ${other.length} 座不是风力涡轮机的建筑`);
  const W = B.filter((b) => b.itemId === WIND);
  if (!W.length) err('没有风力涡轮机');
  for (const b of W) {
    const p = b.localOffset[0];
    if (p.x < 0 || p.y < 0 || p.x >= bp.dragBoxSize.x || p.y >= bp.dragBoxSize.y) err(`风力涡轮机 ${b.index} 在 (${p.x},${p.y})，超出 ${bp.dragBoxSize.x}×${bp.dragBoxSize.y}`);
  }
  const P = (b) => b.localOffset[0];
  // 按行分桶，只比相邻几行
  const rows = new Map();
  for (const b of W) {
    const k = Math.floor(P(b).y);
    if (!rows.has(k)) rows.set(k, []);
    rows.get(k).push(b);
  }
  const near = (b, r) => {
    const out = [];
    for (let k = Math.floor(P(b).y) - Math.ceil(r); k <= Math.floor(P(b).y) + Math.ceil(r); k++) for (const c of rows.get(k) ?? []) if (c !== b) out.push(c);
    return out;
  };
  for (const a of W) for (const b of near(a, WIND_GAP)) {
    if (b.index < a.index) continue;
    const d = Math.hypot((P(a).x - P(b).x) * narrow, P(a).y - P(b).y);
    if (d < WIND_GAP - 1e-9) err(`风力涡轮机 ${a.index} 和 ${b.index} 相距 ${(d * CELL_M).toFixed(2)} m（格宽 ${+narrow.toFixed(3)}），不到 10.5 m`);
  }
  if (W.length) {
    const seen = new Set([W[0].index]);
    for (const todo = [W[0]]; todo.length; ) {
      const a = todo.pop();
      for (const b of near(a, LINK)) if (!seen.has(b.index) && Math.hypot(P(a).x - P(b).x, P(a).y - P(b).y) <= LINK + 1e-9) { seen.add(b.index); todo.push(b); }
    }
    if (seen.size !== W.length) err(`有 ${W.length - seen.size} 台风力涡轮机和其余的连不上`);
  }
  return { ok: errors.length === 0, errors, stats: { units: W.length } };
}

/** 蓝图生成器画图用的模型（字段同 solarModel）：风机按排一组、字母 A，没有带子、物流站 */
export function windModel(r) {
  const byY = new Map();
  for (const b of r.bp.buildings.filter((x) => x.itemId === WIND)) {
    const x = Math.round(b.localOffset[0].x);
    const y = Math.round(b.localOffset[0].y);
    if (!byY.has(y)) byY.set(y, []);
    byY.get(y).push(x);
  }
  const rows = [...byY].sort((a, b) => a[0] - b[0]).map(([cy, xs]) => ({ cy, groups: [{ id: `w${cy}`, letter: 'A', item: '风力涡轮机', factory: '风力涡轮机', kind: 'generator', sub: 'wind', w: 2.3, h: 2.5, dy: 0, count: xs.length, centers: xs.sort((a, b) => a - b), below: 1, above: 1 }] }));
  return { width: r.width, height: r.height, rotated: false, origin: { x: 0, y: 0 }, rows, items: {}, segments: [], legs: [], sorters: [], power: null, stations: [], stubs: [], routes: [], devices: [], streets: [], trunk: null };
}
