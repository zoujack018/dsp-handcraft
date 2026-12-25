// 画布的接触面积（用户 12/25）：鼠标在图上时滚轮放大缩小，出了图滚的是整页。
// 一串滚动只认开头那一下：开头在图外就一直滑页面，滑着滑着图到了鼠标底下也不会突然放大；开头在图上就一直缩放，图缩小了鼠标落到外面也不会突然滑页面。
// 停 GAP 毫秒、或者鼠标挪开了，算新的一串；浏览器还当成同一次滚动的（cancelable 是 false，拦不住），跟着它继续滑页面，不然一边滑一边放大。按着 Ctrl / ⌘ 滚、触控板双指捏：在画布哪里都是缩放
const GAP = 500, MOVED = 40; // 普通鼠标一格一格慢慢滚，两格隔两三百毫秒
/** 接触面积比图往外多留几像素 */
export const REACH = 24;

const areas = new Map(); // 画布 → 在不在图上
let last = -Infinity, at = [0, 0], held = null;
function begin(e) {
  const same = e.timeStamp - last <= GAP && Math.hypot(e.clientX - at[0], e.clientY - at[1]) <= MOVED;
  last = e.timeStamp;
  if (same) return;
  at = [e.clientX, e.clientY];
  held = null;
  if (e.cancelable === false) return;
  for (const [box, inside] of areas) if (box.contains(e.target) && inside(e)) held = box;
}

/** box：一块画布；inside(e)：鼠标在不在图上。返回一个函数：这一下滚轮该不该缩放 */
export function wheelArea(box, inside) {
  if (!areas.size) globalThis.addEventListener?.('wheel', begin, { capture: true, passive: true });
  areas.set(box, inside);
  return (e) => e.ctrlKey || e.metaKey || held === box;
}

/** 滚轮一下缩放几倍（同蓝图画布 web/src/viewer.js）；page 是画布的高（滚轮按页算时用） */
export function wheelFactor(e, page) {
  const d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? page : 1);
  return Math.exp(-Math.max(-150, Math.min(150, d)) * 0.003);
}

/** (x, y) 在不在框里（四边各多 reach） */
export const inRect = (x, y, [l, t, r, b], reach = REACH) => x >= l - reach && x <= r + reach && y >= t - reach && y <= b + reach;

/**
 * 工序图的接触面积（用户画的红框）：一层一个框，从这层卡片的顶到下一层的顶，宽到这层最左、最右的卡片；连线那一截连下一层一起算。
 * cards：每张卡片 [左, 上, 宽, 高]。返回 (x, y, reach) → 在不在里面
 */
export function tierArea(cards) {
  const rows = [];
  for (const [x, y, w, h] of [...cards].sort((a, b) => a[1] - b[1])) {
    const r = rows.at(-1);
    if (r && y < r.t + h / 2) {
      r.l = Math.min(r.l, x);
      r.r = Math.max(r.r, x + w);
      r.b = Math.max(r.b, y + h);
    } else rows.push({ l: x, t: y, r: x + w, b: y + h });
  }
  const boxes = rows.flatMap((r, i) => {
    const n = rows[i + 1];
    return n ? [[r.l, r.t, r.r, r.b], [Math.min(r.l, n.l), r.b, Math.max(r.r, n.r), n.t]] : [[r.l, r.t, r.r, r.b]];
  });
  const top = rows[0]?.t, bottom = rows.at(-1)?.b;
  // 左右、最上、最下各放宽 reach；层和层之间不往上下放宽，不然窄的那层旁边会多出一截
  return (x, y, reach = REACH) => boxes.some(([l, t, r, b]) => x >= l - reach && x <= r + reach && y >= (t === top ? t - reach : t) && y <= (b === bottom ? b + reach : b));
}
