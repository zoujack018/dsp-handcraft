// 实时预览只画「目前最好的那一张」：哪一轮搜出更好的就换上（页面最快 PREVIEW_EVERY 换一次，见 worker/progress.js 的 previewer）。
// 好坏按这一轮目前最好那张（搜索阶段，还没接物流站、供电）的空间利用率比，跨段也照比；
// 不可行的（没有利用率）排在所有可行的后面。都不可行时同一段里比代价，不同段的代价口径不一样（内核、权重会换），新一段的算好。

/**
 * a 比 b 好（b 为 null 时任何 a 都算好）。a、b 是 { space, cost, gen }：space 是利用率，不可行为 null；gen 是第几段搜索
 */
export function previewBetter(a, b) {
  if (!b) return true;
  const sa = a.space ?? -1;
  const sb = b.space ?? -1;
  if (sa !== sb) return sa > sb;
  if (sa >= 0) return false; // 利用率一样：不换，免得图来回跳
  return a.gen !== b.gen ? a.gen > b.gen : a.cost < b.cost;
}

/**
 * 预览给不给看这张排法（长宽比过于离谱的不给看）：设了宽、长上限的不能超出，设了长宽比上限的不能超出；
 * 什么上限都没设时长边不超过短边 4 倍（和规划器判「瘦长、再搜」同一个口径，plan/index.js 的 lanky）。退火刚开始常排出一长条
 */
export function previewShapeOk(m, ro = {}) {
  const { maxWidth, maxHeight, maxAspect } = ro || {};
  if ((maxWidth && m.width > maxWidth) || (maxHeight && m.height > maxHeight)) return false;
  const ratio = Math.max(m.width, m.height) / Math.max(1, Math.min(m.width, m.height));
  if (maxAspect) return ratio <= maxAspect;
  return maxWidth || maxHeight ? true : ratio <= 4;
}
