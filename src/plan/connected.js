// 更改部分段头的位置后，mode 记录的是哪些口留在段头，并不表示最终哪些带走了西边。
// 只有实际全从中间过线、整张图通过检查且两块已排齐时，才省去再留高架的那一遍。
import { crossFrame, crossAspect, LINE_468 } from './crossline.js';
import { LANKY_RATIO } from './layout/shared.js';

export function connectedAfterRetry(result, crossing, tol) {
  if (!Array.isArray(result.mode) || !result.ok || !result.checks?.ok || !result.areas) return false;
  if (!crossing.length || result.west?.length !== 0 || result.mid?.length !== crossing.length) return false;
  const { south, north } = result.areas;
  const { width, ratio } = crossFrame(south, north, LINE_468);
  return ratio <= tol && crossAspect({ width, areas: result.areas }) <= LANKY_RATIO;
}
