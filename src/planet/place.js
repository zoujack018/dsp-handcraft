// 全球：一张排好的图贴在星球的哪几行、哪几格（拼成一张、画布上画整颗星都用）。约定见 docs/globe.md「拼成一张」
import { BANDS } from '../emit/lat-bands.js';
import { plotOf } from './plots.js';

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
export const isSouth = (key) => !!plotOf(key)?.south;
/** 一块地方在第 band 条带里能用第几行到第几行；不是六块里的（直接交来拼的图）整条带都能用 */
function spanOf(key, band) {
  const b = BANDS[band], own = plotOf(key)?.rows;
  return own ? { lo: Math.max(b.lo, own[0]), hi: Math.min(b.hi, own[1]) } : b;
}

/** 图里各个区相对第 0 区：往北几行 row、往东几圈 turn（1 是一整圈） */
function chain(bp, bands) {
  const at = [];
  at[bp.primaryAreaIdx] = { row: 0, turn: 0 };
  for (let left = bp.areas.length - 1, tries = 0; left > 0 && tries < 64; tries++)
    bp.areas.forEach((a, i) => {
      const p = at[a.parentIndex];
      if (at[i] || !p) return;
      at[i] = { row: p.row + a.anchorLocalOffset.y, turn: p.turn + a.tropicAnchor / BANDS[bands[a.parentIndex]].cells - a.anchorLocalOffset.x / BANDS[bands[i]].cells };
      left--;
    });
  const z = at[0];
  return bp.areas.map((_, i) => (at[i] && z ? { row: at[i].row - z.row, turn: at[i].turn - z.turn } : null));
}
/** 没说贴在哪的旧图：照图自己写的一圈几格认带。几个区的贴在分割线上，一个区的在自己那几行里居中，后来的叠在先来的北边 */
function guessPlace(piece, bp, used) {
  const cellsAt = (i) => BANDS.findIndex((b) => b.cells === bp.areas[i].areaSegments * 5);
  if (bp.areas.length > 1) {
    const bands = bp.areas.map((_, i) => cellsAt(i));
    if (bands.includes(-1)) throw new Error(`${nameAt(piece)}这张图认不出是哪几条纬度带的`);
    return { bands, rows: [BANDS[bands[1]].lo - (chain(bp, bands)[1]?.row ?? 0) - BANDS[bands[0]].lo] };
  }
  const { x: w, y: h } = bp.areas[0].size, times = piece.times ?? 1, plot = plotOf(piece.key);
  const list = piece.band != null ? [piece.band] : plot?.bands[0] === 0 ? [0] : !plot || cellsAt(0) > 0 ? [Math.max(0, cellsAt(0))] : plot.bands;
  for (const band of list) {
    const key = `${isSouth(piece.key)} ${band}`, from = used.get(key) ?? 0;
    const around = Math.max(1, Math.floor((BANDS[band].cells + 1) / (w + 1))), n = Math.ceil(times / around), tall = n * h + n - 1;
    const { lo, hi } = spanOf(piece.key, band), most = hi - lo + 1, first = lo - BANDS[band].lo;
    if (w > BANDS[band].cells || from + tall > most) continue;
    const row = from || Math.floor((most - tall) / 2);
    used.set(key, row + tall);
    return { bands: [band], rows: Array.from({ length: n }, (_, k) => first + row + k * (h + 1)), around };
  }
  throw new Error(`${nameAt(piece)}放不下：${w}×${h} 格的图要贴 ${times} 张`);
}
export const nameAt = (piece) => plotOf(piece.key)?.name ?? piece.key;

/** 一块的图 → 摆法：每个区在哪条带、从哪行哪格起，一共几张、几排、一排几张，一张往东挪 1/step 圈的整数倍都落在格上 */
export function sheetOf(piece, bp, used) {
  const told = !!piece.place?.bands, place = told ? piece.place : guessPlace(piece, bp, used), name = nameAt(piece);
  const { bands, rows } = place;
  if (bands.length !== bp.areas.length) throw new Error(`${name}的图有 ${bp.areas.length} 个区，说好的是 ${bands.length} 个`);
  const rel = chain(bp, bands);
  const areas = bp.areas.map((a, i) => {
    const cells = BANDS[bands[i]].cells, col = rel[i] && rel[i].turn * cells;
    if (!rel[i] || Math.abs(col - Math.round(col)) > 0.01) throw new Error(`${name}的图第 ${i + 1} 区和旁边那区对不上格`);
    return { band: bands[i], cells, row: BANDS[bands[0]].lo + rel[i].row, col: Math.round(col), w: a.size.x, h: a.size.y };
  });
  for (const r of rows) for (const [i, a] of areas.entries()) {
    const { lo, hi } = spanOf(piece.key, a.band);
    if (a.row + r < lo || a.row + r + a.h - 1 > hi) throw new Error(`${name}的图第 ${i + 1} 区有 ${a.h} 行，从第 ${a.row + r} 行摆起，出了它能用的 ${lo}~${hi} 行`);
  }
  const step = areas.reduce((g, a) => gcd(g, a.cells), 0);
  // 一排放 n 张时隔 floor(step / n) 步：格数、经线都还是整的
  const roomy = (n) => areas.every((a) => (Math.floor(step / n) * a.cells) / step >= a.w);
  let around = place.around;
  if (around == null) for (around = 1; roomy(around + 1); ) around++;
  if (!roomy(around)) throw new Error(`${name}的图绕一圈摆不下 ${around} 张`);
  const times = piece.times ?? 1;
  if (times > around * rows.length) throw new Error(`${name}的图要贴 ${times} 张，${rows.length} 排、一排 ${around} 张放不下`);
  // 撞了的时候上下还能挪几行：一条带的阵列在带里哪一行都放得下，自己猜的摆法也能挪；产线、跨带的照说好的行
  const free = areas.length === 1 && (!told || plotOf(piece.key)?.lat == null), { lo, hi } = spanOf(piece.key, areas[0].band);
  const down = free ? areas[0].row + Math.min(...rows) - lo : 0, up = free ? hi - (areas[0].row + Math.max(...rows) + areas[0].h - 1) : 0;
  return { key: piece.key, name, south: isSouth(piece.key), bp, areas, rows, around, times, step, down, up };
}
