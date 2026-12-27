// 密排阵列（消耗页）：蓄电器、无线输电塔、矩阵研究站、太阳能板，一种建筑排成方阵，不用带子、物流站，不走排产线的搜索。
//
// 数据（游戏 0.10.35）：建造盒、电线杆连接 / 覆盖来自 out/colliders（模型 46 / 71 / 70 / 55，朝向 0，中心都不偏）；
//   功率、蓄电量来自 prefab 的 PowerDesc（resources.assets 里读的原始字节，每 tick 的焦耳 × 60 = 瓦）。
// 贴蓝图时的碰撞（BuildTool_BlueprintPaste，game-rules 第 35 条）：
//   - 建造盒精确相交就撞（OverlapBox，不留余量）。同种两台的盒子一样大、都朝 0：东西隔够盒宽或南北隔够盒深就不撞；
//     研究站可以叠（multiLevel）但同一层相邻的照样按建造盒查，没有特别的放宽。
//   - 两座电线杆中心距 < 3.5 m 报「电力设施距离太近」（PowerTooClose）。只查自己是电线杆、又不是蓄电器的（`isPowerNode && !isAccumulator`）：
//     无线输电塔、太阳能板要查，蓄电器之间不查，研究站不是电线杆。
// 连网（PowerSystem，game-rules 第 51 条）：两座电线杆的供电点隔得比两者里长的那个连接长度近就连上；新建的一座和范围里每张网最近的一座连，
//   所以范围图连通就是一张网（推断：来自代码）。供电点比地面高 h 时距离按半径 (200.2 + h) / 200.2 放大（行星半径 200 m）。
// 东西向的格子离开赤道变窄，按「建设纬度」那一片最窄的格（ew）查碰撞、按最宽的格（1）查连网。
import { toStr, fromStr } from '../vendor/codec/parser.js';
import { GAME_VERSION, CELL_M } from '../gamedata.js';
import { fits, zoneOpt, zoneNote } from './common.js';
import { POLE_WORK_MW, POLE_IDLE_MW } from './specs.js';

const PLANET_R = 200.2; // 行星半径 200 m + 建筑底面离地 0.2 m
const POWER_GAP = 3.5 / CELL_M; // PowerTooClose：两座电线杆中心距下限（格）
const BOX_MARGIN = 0.02; // 建造盒之间留的余量（格），同太阳能环
const GAP_MARGIN = 0.01; // 电线杆距离留的余量（格），同风电阵列

/**
 * 四种建筑：model 模型号；hx / hy 建造盒半宽（东西）/ 半深（南北），格；link 电线杆连接长度（m，null 不是电线杆）；pp 供电点离地（m）；
 * tooClose 查不查 3.5 m；label / unit 用途（页面上的短词）
 */
export const GRID_KINDS = {
  2206: { id: 2206, name: '蓄电器', model: 46, hx: 1.1141, hy: 1.2733, link: 4.2, pp: 1.7, tooClose: false, label: '储电', unit: 'GJ', draw: { kind: 'accumulator' } },
  2202: { id: 2202, name: '无线输电塔', model: 71, hx: 0.3979, hy: 0.3979, link: 45.5, pp: 6.6, tooClose: true, label: '充电', unit: 'MW', draw: { kind: 'wireless' } },
  2901: { id: 2901, name: '矩阵研究站', model: 70, hx: 2.2282, hy: 2.2282, link: null, pp: 0, tooClose: false, label: '平地', unit: 'm²', draw: { kind: 'lab' } },
  2205: { id: 2205, name: '太阳能板', model: 55, hx: 1.3926, hy: 1.3926, link: 6.75, pp: 0.5, tooClose: true, label: '发电', unit: 'MW', draw: { kind: 'solar' } },
};

// 蓄电器（PowerDesc）：蓄电 540 MJ（maxAcuEnergy 540000000），充电 1.5 MW（inputEnergyPerTick 25000），放电 2.25 MW（outputEnergyPerTick 37500）
export const ACC_MJ = 540;
export const ACC_IN_MW = 1.5;
export const ACC_OUT_MW = 2.25;
// 无线输电塔（PowerDesc）：charger，充电时从电网取 4.8 MW（workEnergyPerTick 80000），平时 90 kW（idleEnergyPerTick 1500）；
// 机甲拿到的是两者之差（PowerSystem：requiredEnergy − idleEnergyPerTick）。覆盖 6.5 m。
// 充电范围（PowerSystem.GameTick）：机甲投到地面（半径 200.2），塔的供电点 × 0.988，覆盖 < 9 m 时 +2.01 m 当半径 r，
//   距离 d ≤ r 才充，比例 min(1, (r² − d²) / 3r)；机甲电量 90% 以下满速（再往上按 ((1 − 电量比) × 10)^0.75 减）。
export { POLE_WORK_MW, POLE_IDLE_MW }; // 无线输电塔用电，数在 specs.js（网页后台一开就要）
export const POLE_MW = POLE_WORK_MW - POLE_IDLE_MW;
const POLE_R = 6.5 + 2.01;
// 太阳能板：每块 360 kW × 行星的光能利用率 × min(1, max(0, 2.5·cos θ + 0.8572445))（PowerGeneratorComponent.EnergyCap_PV，同 solar.js）
export const PANEL_MW = 0.36;
// 研究站平地（PlanetFactory.BuildFinally → FlattenTerrain，建造盒 5.6 × 5.6 m）：盒子以内和外面 1.83 m 以内压到底（modLevel 3），
//   往外到 3.5 m、5.17 m 压 2/3、1/3（fade0 6 m、fade1 1 m：level = (6 − d) / 5 × 3 + 0.5 取整）；只动比地面高的点，
//   挖掉的高度每米每个点给 100 沙土（num16 = 100 × 变化的级数 × 高出地面的米数 / 3），已经压平过的点不再给。
const LAB_HALF_M = 2.8;
export const LAB_FLAT_R = 6 - 2.5 / 0.6; // 1.833 m
/** 单台研究站压到底的面积（m²）：盒子加一圈 1.83 m 的圆角 */
export const LAB_FLAT_M2 = (2 * LAB_HALF_M) ** 2 + 4 * 2 * LAB_HALF_M * LAB_FLAT_R + Math.PI * LAB_FLAT_R ** 2;

/** 太阳能板在纬度 lat（°）一天平均的出力比例（恒星在赤道面上，推断） */
export function solarDayAvg(lat) {
  const c = Math.cos((lat * Math.PI) / 180);
  const N = 3600;
  let s = 0;
  for (let i = 0; i < N; i++) s += Math.min(1, Math.max(0, 2.5 * c * Math.cos((2 * Math.PI * (i + 0.5)) / N) + 0.8572445));
  return s / N;
}

const kindOf = (kind) => {
  const K = GRID_KINDS[Number(kind)];
  if (!K) throw new Error(`密排阵列没有这种建筑：${kind}（有：${Object.keys(GRID_KINDS).join(' ')}）`);
  return K;
};

/** 两台同种建筑隔 (dx, dy) 格（东西格宽 ew）撞不撞：建造盒、3.5 m */
function clash(K, dx, dy, ew) {
  const box = Math.abs(dx) * ew < 2 * K.hx + BOX_MARGIN - 1e-9 && Math.abs(dy) < 2 * K.hy + BOX_MARGIN - 1e-9;
  const near = K.tooClose && Math.hypot(dx * ew, dy) < POWER_GAP + GAP_MARGIN - 1e-9;
  return box || near;
}
/** 两台隔 (dx, dy) 格（按最宽的格）连不连得上 */
const linked = (K, dx, dy) => K.link != null && Math.hypot(dx, dy) * CELL_M * ((PLANET_R + K.pp) / PLANET_R) <= K.link + 1e-9;

/** 间距按半格找：游戏贴蓝图认半格坐标（game-rules 第 47 条，用户贴过配电站落在半格上的发射井阵列） */
const STEP = 0.5;
/**
 * 这片纬度（最窄格宽 ew）下的间距：一排里东西隔 dx 格，相邻两排南北隔 dy、奇数排往东错开 sx（都按半格找，sx 在 0 到 dx 之间）。
 * 交错排（三角形排）比方格密：只受 3.5 m 限制的电线杆（无线输电塔、太阳能板）大约密三成。
 * 任两台不撞（查到隔 3 排、3 台）；是电线杆的，同排相邻和相邻两排最近的那对要连得上。挑 dx × dy 最小的，一样大不错开
 */
export function gridPitch(kind, ew) {
  const K = kindOf(kind);
  let best = null;
  const need = Math.min(2 * K.hx + BOX_MARGIN, K.tooClose ? POWER_GAP : Infinity) / ew; // 同排相邻至少隔这么多格（按电线杆距离或建造盒，取小的那个当下限）
  const lo = Math.max(STEP, Math.ceil(need / STEP - 1e-9) * STEP - STEP);
  for (let dx = lo; dx <= lo + 6 + 1e-9; dx += STEP) for (let sx = 0; sx < dx - 1e-9; sx += STEP) {
    for (let dy = STEP; dy <= 3 * Math.ceil(2 * K.hy + 1); dy += STEP) {
      let bad = false;
      for (let j = 0; j <= 3 && !bad; j++) for (const par of [0, 1]) for (let k = -3; k <= 3 && !bad; k++) {
        if (j === 0 && k === 0) continue;
        const shift = j % 2 ? (par ? sx - dx : sx) : 0;
        bad = clash(K, k * dx + shift, j * dy, ew);
      }
      if (bad) continue;
      if (K.link != null && !(linked(K, dx, 0) && (linked(K, sx, dy) || linked(K, sx - dx, dy)))) break;
      if (!best || dx * dy < best.dx * best.dy - 1e-9) best = { dx, dy, sx };
      break;
    }
  }
  if (!best) throw new Error(`${K.name}在这片纬度排不出连得上的间距。`);
  return best;
}

/** n 台排 rows 排、每排最多 m 台（奇数排往东错开 sx）的外框和位置 */
function layout(K, n, rows, m, p, ew) {
  const pos = [];
  for (let r = 0; r < rows && pos.length < n; r++) for (let k = 0; k < m && pos.length < n; k++) pos.push({ x: p.dx * k + (r % 2 ? p.sx : 0), y: p.dy * r });
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of pos) {
    x0 = Math.min(x0, Math.floor(q.x - K.hx / ew));
    x1 = Math.max(x1, Math.ceil(q.x + K.hx / ew));
    y0 = Math.min(y0, Math.floor(q.y - K.hy));
    y1 = Math.max(y1, Math.ceil(q.y + K.hy));
  }
  return { pos, width: x1 - x0 + 1, height: y1 - y0 + 1, x0, y0 };
}

/** 研究站压到底的总面积（m²）：每台盒子加一圈 1.83 m，连在一起的只算一次（按最窄的格，沿南北每 5 cm 一条量东西长度） */
function labFlatArea(pos, ew) {
  const P = pos.map((q) => ({ x: q.x * ew * CELL_M, y: q.y * CELL_M }));
  const reach = LAB_HALF_M + LAB_FLAT_R;
  const byY = new Map();
  for (const q of P) {
    if (!byY.has(q.y)) byY.set(q.y, []);
    byY.get(q.y).push(q.x);
  }
  const rows = [...byY].sort((a, b) => a[0] - b[0]);
  const ylo = rows[0][0] - reach;
  const yhi = rows.at(-1)[0] + reach;
  const step = 0.05;
  let area = 0;
  for (let y = ylo + step / 2; y < yhi; y += step) {
    const seg = [];
    for (const [cy, xs] of rows) {
      const t = Math.abs(y - cy);
      if (t > reach) continue;
      const half = LAB_HALF_M + (t <= LAB_HALF_M ? LAB_FLAT_R : Math.sqrt(Math.max(0, LAB_FLAT_R ** 2 - (t - LAB_HALF_M) ** 2)));
      for (const x of xs) seg.push([x - half, x + half]);
    }
    seg.sort((a, b) => a[0] - b[0]);
    let end = -Infinity;
    for (const [a, b] of seg) {
      if (b <= end) continue;
      area += (b - Math.max(a, end)) * step;
      end = b;
    }
  }
  return area;
}

/**
 * 机甲站在阵列中间时最多拿到的充电功率（MW）和满速的塔数（按最窄的格）：在所有塔的平均位置周围一个间距见方里每 1/8 间距试一处，取最大
 */
function chargeAtCentre(pos, p, ew) {
  const P = pos.map((q) => ({ x: q.x * ew * CELL_M, y: q.y * CELL_M }));
  const cx = P.reduce((s, q) => s + q.x, 0) / P.length;
  const cy = P.reduce((s, q) => s + q.y, 0) / P.length;
  const top = (PLANET_R + 6.6) * 0.988; // 供电点 × 0.988 到星心的距离
  const at = (mx, my) => {
    let mw = 0;
    let full = 0;
    for (const q of P) {
      const a = Math.hypot(q.x - mx, q.y - my) / PLANET_R;
      const d2 = top * top + PLANET_R * PLANET_R - 2 * top * PLANET_R * Math.cos(a);
      if (d2 > POLE_R * POLE_R) continue;
      const k = Math.min(1, (POLE_R * POLE_R - d2) / (3 * POLE_R));
      if (k >= 1) full++;
      mw += POLE_MW * k;
    }
    return { mw, full };
  };
  let best = null;
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
    const c = at(cx + (i / 8) * p.dx * ew * CELL_M, cy + (j / 8) * p.dy * CELL_M);
    if (!best || c.mw > best.mw) best = c;
  }
  return best;
}

/**
 * 密排阵列。kind 物品 ID（2206 蓄电器、2202 无线输电塔、2901 矩阵研究站、2205 太阳能板）。
 * grid = { cols, rows }：正好每排 cols 台、rows 排，放不进那片纬度带就报错；不给 grid 给 count：装得下 count 台、在纬度带以内、
 * 外接 16:9 框最小的形状，一张放不下就分几份粘贴，返回其中一份。zone 建设纬度；maxAspect 长宽比上限（只管 count）；lumino 光能利用率（倍数）（太阳能板）。
 */
export function gridArray(kind, { count = null, grid = null, zone = 'equator', maxAspect = null, title, lumino = 1, early = false } = {}) {
  const K = kindOf(kind);
  const z = zoneOpt(zone);
  const o = { maxWidth: z.cells, maxHeight: z.rows, maxAspect };
  const p = gridPitch(K.id, z.ew);
  let need, n, size, copies = 1;
  if (grid) {
    const cols = Math.floor(Number(grid.cols));
    const rows = Math.floor(Number(grid.rows));
    if (!(cols >= 1 && rows >= 1)) throw new Error('排法要给每排几台、几排（都至少 1）。');
    n = need = cols * rows;
    const g = layout(K, n, rows, cols, p, z.ew);
    if (g.width > o.maxWidth || g.height > o.maxHeight) throw new Error(`${cols}×${rows} 台${K.name}放不进「建设纬度」${z.name}：图 ${g.width}×${g.height} 格，最多 ${o.maxWidth}×${o.maxHeight}。`);
    size = { rows, m: cols };
  } else {
    if (!(Number(count) >= 1)) throw new Error('要给台数或排法。');
    need = Math.ceil(Number(count) - 1e-9);
    const sizeFor = (k) => {
      let best = null;
      for (let rows = 1; rows <= k; rows++) {
        const m = Math.ceil(k / rows);
        const g = layout(K, k, rows, m, p, z.ew);
        if (g.height > o.maxHeight) break;
        if (!fits(g, o)) continue;
        const box = Math.max(g.width / 16, g.height / 9);
        if (!best || box < best.box - 1e-9) best = { rows, m, box };
      }
      return best;
    };
    n = need;
    size = sizeFor(n);
    while (!size && n > 1) {
      copies++;
      n = Math.ceil(need / copies);
      size = sizeFor(n);
    }
    if (!size) throw new Error(`${K.name}阵列在「建设纬度」${z.name}放不下一台。`);
  }
  const g = layout(K, n, size.rows, size.m, p, z.ew);
  const B = g.pos.map((q, i) => ({
    index: i, areaIndex: 0,
    localOffset: [{ x: q.x - g.x0, y: q.y - g.y0, z: 0 }, { x: q.x - g.x0, y: q.y - g.y0, z: 0 }],
    yaw: [0, 0], tilt: 0, pitch: 0, tilt2: 0, pitch2: 0,
    itemId: K.id, modelIndex: K.model,
    outputObjIdx: -1, inputObjIdx: -1, outputToSlot: 0, inputFromSlot: 0, outputFromSlot: 0, inputToSlot: 0, outputOffset: 0, inputOffset: 0,
    recipeId: 0, filterId: 0, parameters: null,
  }));
  const { width, height } = g;
  const L = Number(lumino) > 0 ? Number(lumino) : 1;
  const fmt = (v) => early && v < 1 ? +v.toPrecision(3) : +v.toFixed(v >= 100 ? 0 : 1);
  let per, use, extra = {};
  const notes = [];
  if (K.id === 2206) {
    per = ACC_MJ;
    use = { label: K.label, unit: 'GJ', total: (n * ACC_MJ) / 1000 };
    extra = { inMW: n * ACC_IN_MW, outMW: n * ACC_OUT_MW };
    notes.push(`每台蓄电器存 ${ACC_MJ} MJ，${n} 台共 ${fmt(use.total)} GJ。`);
    notes.push(`每台充电 ${ACC_IN_MW} MW、放电 ${ACC_OUT_MW} MW；${n} 台最多一起放 ${fmt(extra.outMW)} MW。`);
    notes.push('蓄电器挨着连成一张网；旁边放一座电力感应塔就接上你的电网。');
  } else if (K.id === 2202) {
    const c = chargeAtCentre(g.pos, p, z.ew);
    per = POLE_MW;
    use = { label: K.label, unit: 'MW', total: c.mw };
    extra = { fullPoles: c.full, idleMW: n * POLE_IDLE_MW };
    notes.push(`每座无线输电塔给机甲充电约 ${+POLE_MW.toFixed(2)} MW，站在塔边上才充得到。`);
    notes.push(`站在阵列中间最多约 ${fmt(c.mw)} MW；远处的塔够不着，铺得再大也不更快。`);
    notes.push(`充电时每座从电网取 ${POLE_WORK_MW} MW，平时每座 ${POLE_IDLE_MW * 1000} kW。`);
    notes.push('塔和塔连成一张网，挨着你的电网贴上就接上。');
  } else if (K.id === 2901) {
    const area = labFlatArea(g.pos, z.ew);
    per = LAB_FLAT_M2;
    use = { label: K.label, unit: 'm²', total: area };
    notes.push(`研究站建好就把脚下的地压平，挖出的土算进沙土；不用接电、不用喂料。`);
    notes.push(`${n} 台约压平 ${Math.round(area)} 平方米。`);
    notes.push('地面越高沙土越多；已经平了的地方没有沙土。');
  } else {
    const lat = z.from ?? 0;
    const avg = solarDayAvg(lat);
    per = PANEL_MW * L;
    const peak = n * PANEL_MW * L;
    use = { label: K.label, unit: 'MW', total: peak * avg, peak };
    extra = { peakMW: peak, avgMW: peak * avg, mw: peak * avg, lumino: L, dayAvg: avg };
    notes.push(`每块太阳能板白天最多 ${PANEL_MW * 1000} kW；${n} 块白天约 ${fmt(peak)} MW。`);
    notes.push(`夜里不发电，一天平均约 ${fmt(peak * avg)} MW。`);
    notes.push('板和板挨着连成一张网，挨着你的电网贴上就接上。');
  }
  notes.push(zoneNote(K.name, p.dx, height, z));
  if (copies > 1) notes.unshift(`要 ${need} 台，一张放不下（「建设纬度」${z.name}的纬度带 ${z.rows} 行、一圈 ${z.cells} 格），分 ${copies} 份粘贴，每份 ${n} 台。`);
  const bp = {
    header: {
      layout: 10,
      icons: [K.id, 0, 0, 0, 0],
      time: new Date(),
      gameVersion: GAME_VERSION,
      shortDesc: title ?? `${K.name}阵列 ${n} 台`,
      desc: `${width}×${height} 格；${K.name} ${n} 台，${K.label}约 ${fmt(use.total)} ${use.unit}。dsp-handcraft 生成`,
    },
    version: 2,
    cursorOffset: { x: Math.floor(width / 2), y: Math.floor(height / 2) },
    cursorTargetArea: 0,
    dragBoxSize: { x: width, y: height },
    primaryAreaIdx: 0,
    areas: [{ index: 0, parentIndex: -1, tropicAnchor: 0, areaSegments: 200, anchorLocalOffset: { x: 0, y: 0 }, size: { x: width, y: height } }],
    buildings: B,
  };
  const legend = `图中是${K.name}（先画成方块），排成方阵，没有带子、物流站。`;
  return { str: toStr(bp), bp, width, height, kind: K.id, name: K.name, units: n, need, copies, per, use, ...extra, pitch: p, rows: size.rows, m: size.m, notes, legend, narrow: z.ew, zone: z.key, spray: 0, proPerMin: 0, power: '', station: null, sorter: 2013 };
}

/**
 * 密排阵列的独立检查：只读蓝图字符串。只有这一种建筑（全息信标不算），模型号对、在地面一层、没有连接；都在外框里；
 * 按 narrow（这一片最窄的格宽）两两不撞（建造盒、3.5 m）；是电线杆的按最宽的格（1）连成一张网。kind 没给按第一座建筑认
 */
export function checkGridArray(str, { kind = null, narrow = 0.829 } = {}) {
  const bp = fromStr(str.trim());
  const errors = [];
  const err = (m) => errors.length < 100 && errors.push(m);
  const all = bp.buildings.filter((b) => b.itemId !== 2401);
  const K = GRID_KINDS[Number(kind ?? all[0]?.itemId)];
  if (!K) return { ok: false, errors: [`不是密排阵列的建筑：${kind ?? all[0]?.itemId}`], stats: { units: 0 } };
  const other = all.filter((b) => b.itemId !== K.id);
  if (other.length) err(`有 ${other.length} 座不是${K.name}的建筑`);
  const W = all.filter((b) => b.itemId === K.id);
  if (!W.length) err(`没有${K.name}`);
  const P = (b) => b.localOffset[0];
  for (const b of W) {
    const p = P(b);
    if (b.modelIndex !== K.model) err(`${K.name} ${b.index} 的模型号是 ${b.modelIndex}，应是 ${K.model}`);
    if (p.x < 0 || p.y < 0 || p.x >= bp.dragBoxSize.x || p.y >= bp.dragBoxSize.y) err(`${K.name} ${b.index} 在 (${p.x},${p.y})，超出 ${bp.dragBoxSize.x}×${bp.dragBoxSize.y}`);
    if ((p.z ?? 0) !== 0 || b.inputObjIdx !== -1 || b.outputObjIdx !== -1) err(`${K.name} ${b.index} 不在地面一层或接了东西`);
    if (b.yaw[0] % 90 !== 0) err(`${K.name} ${b.index} 朝向 ${b.yaw[0]}，不是正的`);
  }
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
  // 朝向转 90° 时盒子东西、南北对调，按两边里大的查
  const h = Math.max(K.hx, K.hy);
  for (const a of W) for (const b of near(a, Math.max(2 * h, K.tooClose ? POWER_GAP : 0) + 1)) {
    if (b.index < a.index) continue;
    const dx = (P(a).x - P(b).x) * narrow;
    const dy = P(a).y - P(b).y;
    const turned = (a.yaw[0] - b.yaw[0]) % 180 !== 0 || a.yaw[0] % 180 !== 0;
    const hx = turned ? h : K.hx;
    const hy = turned ? h : K.hy;
    if (Math.abs(dx) < 2 * hx - 1e-9 && Math.abs(dy) < 2 * hy - 1e-9) err(`${K.name} ${a.index} 和 ${b.index} 的建造盒相撞（格宽 ${+narrow.toFixed(3)}）`);
    else if (K.tooClose && Math.hypot(dx, dy) < POWER_GAP - 1e-9) err(`${K.name} ${a.index} 和 ${b.index} 相距 ${(Math.hypot(dx, dy) * CELL_M).toFixed(2)} m，不到 3.5 m（格宽 ${+narrow.toFixed(3)}）`);
  }
  if (K.link != null && W.length) {
    const reach = K.link / CELL_M;
    const seen = new Set([W[0].index]);
    for (const todo = [W[0]]; todo.length; ) {
      const a = todo.pop();
      for (const b of near(a, reach)) if (!seen.has(b.index) && linked(K, P(a).x - P(b).x, P(a).y - P(b).y)) { seen.add(b.index); todo.push(b); }
    }
    if (seen.size !== W.length) err(`有 ${W.length - seen.size} 座${K.name}和其余的连不上`);
  }
  return { ok: errors.length === 0, errors, stats: { units: W.length } };
}

/** 蓝图生成器画图用的模型（字段同 windModel）：按排一组、字母 A，没有带子、物流站 */
export function gridModel(r) {
  const K = kindOf(r.kind ?? r.bp.buildings[0]?.itemId);
  const byY = new Map();
  for (const b of r.bp.buildings.filter((x) => x.itemId === K.id)) {
    const x = Math.round(b.localOffset[0].x * 2) / 2; // 半格坐标照原样画
    const y = Math.round(b.localOffset[0].y * 2) / 2;
    if (!byY.has(y)) byY.set(y, []);
    byY.get(y).push(x);
  }
  const shape = { ...K.draw, w: +(2 * K.hx).toFixed(2), h: +(2 * K.hy).toFixed(2), dy: 0 };
  const rows = [...byY].sort((a, b) => a[0] - b[0]).map(([cy, xs]) => ({ cy, groups: [{ id: `g${cy}`, letter: 'A', item: K.name, factory: K.name, ...shape, count: xs.length, centers: xs.sort((a, b) => a - b), below: 1, above: 1 }] }));
  return { width: r.width, height: r.height, rotated: false, origin: { x: 0, y: 0 }, rows, items: {}, segments: [], legs: [], sorters: [], power: null, stations: [], stubs: [], routes: [], devices: [], streets: [], trunk: null };
}
