// 跨线图、切块拼的大图占几格、用上了几成：页面读数、上报、继续优化照同一份算。

/** 跨 46.8° 线的两块不一样宽：各自的宽 × 长相加 */
export const crossArea = ({ south, north }) => south.x * south.y + north.x * north.y;
/** 空间利用率。普通的图后台给了；跨线图、大图照后台数好的格子（metrics/blueprint.js 的 placedCells）算，没数过的是 null */
export function spaceOf(d) {
  if (!d.cross && !d.mosaic) return d.metrics?.space?.space ?? null;
  const area = d.cross ? crossArea(d.cross) : d.mosaic.w * d.mosaic.h, used = d.cells?.used;
  return used > 0 && used <= area ? used / area : null;
}
