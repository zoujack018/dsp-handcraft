import { RECIPES } from '../../src/gamedata.js';

/** 图纸和图例用产量最多的产物，同量取配方里的第一个。 */
export function productOf(recipeId) {
  if (!(recipeId > 0)) return 0;
  const outs = RECIPES.get(recipeId)?.outputs;
  return outs?.reduce((a, x) => x.count > a.count ? x : a, outs[0])?.id ?? 0;
}
