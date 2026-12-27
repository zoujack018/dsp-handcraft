// 解开的蓝图（src/vendor/codec/parser.js 的 fromStr）→ 画图、点开建筑要的建筑表。同旧版 web/src/viewer-app.js 的 lookOf：
// 跨纬度的蓝图各区照 areaShifts 摆到一张图上（全球蓝图居中摞，src/view/areas.js）
import { areaShifts } from '../../../src/view/areas.js';
import { recipe as recipeOf } from '../../../src/gamedata.js';

/** 配方的主产物（出得最多的那样）；没配方、认不出的是 0 */
const productOf = (id) => {
  if (!(id > 0)) return 0;
  try {
    const outs = recipeOf(id).outputs;
    return outs.reduce((a, x) => (x.count > a.count ? x : a), outs[0]).id;
  } catch {
    return 0;
  }
};

/** 每座建筑：index、itemId、at（每个落点 [x, y, z]，游戏坐标）、yaw、out / in（连着的建筑）、product、recipeId、filter、label、parameters */
export function lookOf(bp) {
  const shift = areaShifts(bp.areas);
  return bp.buildings.map((b) => ({
    index: b.index,
    itemId: b.itemId,
    at: b.localOffset.map((o) => [o.x + (shift[b.areaIndex ?? 0]?.[0] ?? 0), o.y + (shift[b.areaIndex ?? 0]?.[1] ?? 0), o.z]),
    yaw: b.yaw?.[0] ?? 0,
    out: b.outputObjIdx,
    in: b.inputObjIdx,
    product: productOf(b.recipeId),
    recipeId: b.recipeId,
    filter: b.filterId || 0,
    label: b.parameters?.iconId || 0,
    parameters: b.parameters,
  }));
}

/** 游戏版本只留前三段（0.10.32.25552 → 0.10.32） */
export const shortVersion = (v) => String(v ?? '').split('.').slice(0, 3).join('.');
