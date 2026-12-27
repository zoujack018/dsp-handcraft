// 太阳能环：照用户给的「星球太阳能聚能环」（作者 Gnoor，out/exp-tab/ref/solar-ring.txt）绕赤道一整圈铺太阳能板，排数按要多少 MW 定。
//
// 原图：999 块太阳能板，3 排 × 333 块，东西、南北都隔 3 格，一张 998 × 7 的图（赤道那条带一圈 1000 格）：每排从 x=0 到 498、
//   502 到 997，中间那处隔 4 格，首尾绕回来隔 3 格（照抄）；
//   没有电力感应塔：太阳能板自己是电线杆（连接长度 6.75 m，游戏数据），隔 3 格连成一张网，挨着你的电网贴上就接上。
// 太阳能板建造盒 2.79 格见方（out/colliders 模型 55）。东西隔 3 格要格宽 × 3 ≥ 2.79 再留 0.02 格余量（两块离赤道远了北边那两个角
//   往一起凑），即离赤道 20.7° 以内（格行 ±57）；所以图要中线对着赤道贴，最多 39 排。
// 发电（游戏代码 PowerGeneratorComponent.EnergyCap_PV）：每块 360 kW × 行星的光能利用率 × min(1, max(0, 2.5·cos θ + 0.857))，θ 是板和恒星的夹角：
//   夹角 86.7° 以内满功率、110° 以外没有。绕一整圈平均 0.546（恒星偏离赤道面 0~30° 都在 0.546~0.553），所以一圈的出力不随星球自转变，
//   每块平均约 0.197 MW × 光能利用率，一排 333 块约 65.5 MW。
import { toStr, fromStr } from '../vendor/codec/parser.js';
import { BEACON_ID } from '../codec/beacon.js';
import { GAME_VERSION } from '../gamedata.js';

const PANEL = 2205;
const PANEL_MODEL = 55;
export const PANEL_BOX = 2 * 1.3926; // 建造盒边长（格）
export const RING_CELLS = 1000; // 赤道那条带一圈几格
const PITCH = 3;
const PER_ROW = Math.floor(RING_CELLS / PITCH); // 333
const THIRD = PER_ROW / 3; // 批量建造一级能贴 111 块，沿赤道接三次只在合口处多一格
const WIDTH = 998; // 原图的宽
const SKIP = 167; // 每排第几块起往东多挪 1 格（原图 498 → 502 那处隔 4 格）
const xOf = (k) => PITCH * k + (k >= SKIP ? 1 : 0);
export const MAX_ROWS = 39;
export const PANEL_MW = 0.36;
export const RING_AVG = 0.546;

/** 一排一圈平均多少 MW（光能利用率 lumino，倍数） */
export const rowMW = (lumino = 1) => PER_ROW * PANEL_MW * RING_AVG * lumino;

/**
 * 太阳能环。mw 要多少（一圈平均）；lumino 光能利用率（倍数，默认 1）。返回一张整圈的图；要的超过 39 排（光能利用率 100% 时约 2550 MW）就给 39 排，说明里写。
 */
export function solarRing(mw, { lumino = 1, title, section = false } = {}) {
  const L = Number(lumino) > 0 ? Number(lumino) : 1;
  const want = Math.max(1, Math.ceil(mw / rowMW(L) - 1e-9));
  const totalRows = Math.min(MAX_ROWS, want);
  const rows = section ? 1 : totalRows;
  const perRow = section ? THIRD : PER_ROW;
  const width = section ? xOf(THIRD - 1) + 1 : WIDTH;
  const B = [];
  for (let j = 0; j < rows; j++) {
    for (let k = 0; k < perRow; k++) {
      B.push({
        index: B.length, areaIndex: 0,
        localOffset: [{ x: xOf(k), y: PITCH * j, z: 0 }, { x: xOf(k), y: PITCH * j, z: 0 }],
        yaw: [0, 0], tilt: 0, pitch: 0, tilt2: 0, pitch2: 0,
        itemId: PANEL, modelIndex: PANEL_MODEL,
        outputObjIdx: -1, inputObjIdx: -1, outputToSlot: 0, inputFromSlot: 0, outputFromSlot: 0, inputToSlot: 0, outputOffset: 0, inputOffset: 0,
        recipeId: 0, filterId: 0, parameters: null,
      });
    }
  }
  const height = PITCH * (rows - 1) + 1;
  const panels = B.length;
  const avgMW = panels * PANEL_MW * RING_AVG * L;
  const peakMW = panels * PANEL_MW * L;
  const reach = +(((height - 1) / 2 + 1.4) * 0.36).toFixed(1);
  const bp = {
    header: {
      layout: 10,
      icons: [PANEL, 0, 0, 0, 0],
      time: new Date(),
      gameVersion: GAME_VERSION,
      shortDesc: title ?? (section ? `太阳能板 ${panels} 块` : `太阳能环 ${rows} 排`),
      desc: section ? '沿赤道首尾相接，每排贴三张。' : `${width}×${height} 格；太阳能板 ${panels} 块，绕赤道一整圈，光能利用率 ${Math.round(L * 100)}% 时平均约 ${Math.round(avgMW)} MW。dsp-handcraft 生成`,
    },
    version: 2,
    cursorOffset: { x: Math.floor(width / 2), y: Math.floor(height / 2) },
    cursorTargetArea: 0,
    dragBoxSize: { x: width, y: height },
    primaryAreaIdx: 0,
    areas: [{ index: 0, parentIndex: -1, tropicAnchor: 0, areaSegments: 200, anchorLocalOffset: { x: 0, y: 0 }, size: { x: width, y: height } }],
    buildings: B,
  };
  const copies = section ? totalRows * 3 : 1;
  const notes = section ? [`要贴 ${copies} 张`, bp.header.desc] : [
    `一整圈 ${rows} 排、每排 ${PER_ROW} 块，共 ${panels} 块太阳能板，东西、南北都隔 ${PITCH} 格（同原图）。`,
    `按光能利用率 ${Math.round(L * 100)}% 算：每块满功率 ${PANEL_MW * 1000} kW，绕一圈平均有 ${Math.round(RING_AVG * 100)}% 的板在满功率，整圈平均约 ${Math.round(avgMW)} MW（全满 ${Math.round(peakMW)} MW），不随昼夜变。`,
    `图宽 ${WIDTH} 格，正好绕赤道一圈：要贴在赤道上、图的中线对着赤道，整张在离赤道 ${reach}° 以内（太阳能板东西隔 ${PITCH} 格，再往外格子变窄就撞）。`,
    '没放电力感应塔：板和板挨着连成一张网，挨着你的电网贴上就接上。',
  ];
  if (want > totalRows) notes.unshift(`要 ${want} 排，赤道一圈最多 ${MAX_ROWS} 排（约 ${Math.round(MAX_ROWS * rowMW(L))} MW），这张给了 ${MAX_ROWS} 排。`);
  const legend = section ? '' : `图中是太阳能板（先画成方块），一排 ${PER_ROW} 块绕赤道一整圈，没有带子、没有物流站。`;
  return { str: toStr(bp), bp, width, height, rows, totalRows, section, want, panels, units: panels, perRow, avgMW, peakMW, lumino: L, reach, notes, legend, copies, per: PANEL_MW * RING_AVG * L, spray: 0, proPerMin: 0, power: '', station: null, sorter: 2013 };
}

/**
 * 太阳能环的独立检查：只读蓝图字符串。整圈按 1000 格绕回来；图中线对着赤道时最外一排的格宽下，同一排相邻两块的建造盒（2.79 格）不碰；
 * 每块东、西都有邻居（隔 3 格，有一处隔 4 格），排和排隔 3 格；图宽不超过一圈，高放得进赤道那条带（161 行）。
 */
export function checkSolarRing(str, { section = false, totalRows = 1 } = {}) {
  const bp = fromStr(str.trim());
  const errors = [];
  const err = (m) => errors.length < 100 && errors.push(m);
  const B = bp.buildings.filter((b) => b.itemId !== BEACON_ID); // 信标放在圈外一点，不算板
  let H = bp.dragBoxSize.y;
  if (bp.dragBoxSize.x >= RING_CELLS) err(`图宽 ${bp.dragBoxSize.x} 格，赤道一圈只有 ${RING_CELLS} 格`);
  if (H > 161) err(`图高 ${H} 格，放不进赤道那条带（161 行）`);
  const other = B.filter((b) => b.itemId !== PANEL);
  if (other.length) err(`有 ${other.length} 座不是太阳能板的建筑`);
  const rows = new Map();
  for (const b of B) {
    const p = b.localOffset[0];
    if (p.x < 0 || p.y < 0 || p.x >= bp.dragBoxSize.x || p.y >= bp.dragBoxSize.y) err(`太阳能板 ${b.index} 在 (${p.x},${p.y})，超出 ${bp.dragBoxSize.x}×${H}`);
    if (!rows.has(p.y)) rows.set(p.y, []);
    rows.get(p.y).push(p.x);
  }
  // 只在明示的分段排法下展开，原图仍须自身闭环。三段的两处拼口和一处合口一并查。
  if (section) {
    const xs = rows.get(0);
    if (xs?.length !== 111 || B.length !== 111 || H !== 1 || bp.dragBoxSize.x !== 331 ||
        !Number.isInteger(totalRows) || totalRows < 1 || totalRows > MAX_ROWS) err('太阳能环分段不对');
    else {
      const ring = [0, 333, 666].flatMap((dx) => xs.map((x) => x + dx));
      for (let j = 0; j < totalRows; j++) rows.set(j * PITCH, ring);
      H = (totalRows - 1) * PITCH + 1;
    }
  }
  const ys = [...rows.keys()].sort((a, b) => a - b);
  for (let i = 1; i < ys.length; i++) if (ys[i] - ys[i - 1] < PANEL_BOX) err(`第 ${ys[i - 1]}、${ys[i]} 行的太阳能板南北相撞`);
  // 中线对着赤道时，离赤道最远那一排（行中心）的格宽
  const mid = (H - 1) / 2;
  for (const y of ys) {
    const r = Math.cos(((Math.abs(y - mid) * 0.36) * Math.PI) / 180);
    const xs = rows.get(y).sort((a, b) => a - b);
    for (let i = 0; i < xs.length; i++) {
      const gap = i + 1 < xs.length ? xs[i + 1] - xs[i] : xs[0] + RING_CELLS - xs[i];
      if (gap * r < PANEL_BOX + 0.02) err(`第 ${y} 行 x=${xs[i]} 和下一块隔 ${gap} 格，离赤道 ${(Math.abs(y - mid) * 0.36).toFixed(1)}° 处（格宽 ${r.toFixed(3)}）相撞`);
      if (gap > PITCH + 1) err(`第 ${y} 行 x=${xs[i]} 和下一块隔 ${gap} 格，连不成一圈`);
    }
  }
  return { ok: errors.length === 0, errors, stats: { panels: B.length - other.length, rows: ys.length } };
}

/** 蓝图生成器画图用的模型（字段同 receiverModel）：太阳能板按排一组、字母 A，没有带子、物流站 */
export function solarModel(r) {
  const byY = new Map();
  for (const b of r.bp.buildings) {
    const x = Math.round(b.localOffset[0].x);
    const y = Math.round(b.localOffset[0].y);
    if (!byY.has(y)) byY.set(y, []);
    byY.get(y).push(x);
  }
  const rows = [...byY].sort((a, b) => a[0] - b[0]).map(([cy, xs]) => ({ cy, groups: [{ id: `p${cy}`, letter: 'A', item: '太阳能板', factory: '太阳能板', kind: 'solar', count: xs.length, centers: xs.sort((a, b) => a - b), below: 1, above: 1 }] }));
  return { width: r.width, height: r.height, rotated: false, origin: { x: 0, y: 0 }, rows, items: {}, segments: [], legs: [], sorters: [], power: null, stations: [], stubs: [], routes: [], devices: [], streets: [], trunk: null };
}
