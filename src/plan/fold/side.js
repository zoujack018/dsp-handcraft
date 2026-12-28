// 跨线图剪开的一半（seam.js），离 46.8° 线多远有两样规矩：隔着线的两座站不能太近，挨得紧的工厂只在格子够宽的那几行放得下。
// 读图（parse.js）、交给引擎（whole.js）时算好，引擎照着摆（rust/crates/fold/src/vertical.rs）
import { lineZone, rowFits } from '../../gamedata.js';

const ROW = (2 * Math.PI) / 1000; // 一行 0.36°
const R = 200.2; // 站的底座在这么大的球面上（emit/check.js 的 SPHERE_R）
/** 线南一座站 [第几列, 离线几行]、线北一座站，中心离几米（算法同 emit/check.js 的 crossGeo） */
export function apart(line, [xs, ds], [xn, dn]) {
  const a = (line - ds) * ROW;
  const b = (line + 1 + dn) * ROW;
  const turn = 2 * Math.PI * (xs / lineZone('south').cells - xn / lineZone('north').cells);
  return 2 * R * Math.sqrt(Math.sin((a - b) / 2) ** 2 + Math.cos(a) * Math.cos(b) * Math.sin(turn / 2) ** 2);
}
/** 编号 id 的站中心在第 0、1、2… 列时离线至少几行。原图宽 w，叠矮了图可能变宽、站跟着往外挪，多算 WIDER 列 */
export function clearRows({ top, foes }, id, w) {
  const line = lineZone('south').bands[0].hi;
  const list = foes.get(id) ?? [];
  if (!list.length) return [];
  const near = (x, d) => list.some((f) => apart(line, ...(top ? [[x, d], [f.x, f.d]] : [[f.x, f.d], [x, d]])) < f.need);
  return Array.from({ length: w + WIDER }, (_, x) => {
    let d = 0;
    while (d < MOST_ROWS && near(x, d)) d++;
    return d;
  });
}
const MOST_ROWS = 50;
const WIDER = 80;

const fits = new Map();
/** 一行工厂 [[第几列, 哪种], …]（左到右）的中心离线最少（near）、最多（far）几行才不撞：东西向一格越往北越窄，挨得紧的只在够宽的那几行放得下 */
export function rowRange(side, row) {
  let near = 0;
  let far = Infinity;
  for (let i = 1; i < row.length; i++) {
    const [[x, a], [z, b]] = [row[i - 1], row[i]];
    const key = `${side} ${a} ${b} ${z - x}`;
    if (!fits.has(key)) {
      const ok = Array.from({ length: lineZone(side).rows }, (_, k) => rowFits(a, b, z - x, side, k));
      fits.set(key, ok.includes(true) ? [ok.indexOf(true), ok.lastIndexOf(true)] : [0, ok.length]);
    }
    const [lo, hi] = fits.get(key);
    near = Math.max(near, lo);
    far = Math.min(far, hi);
  }
  return { near, far };
}

