// 单层图案沿用「单层」分类的标准。保留上色前的图纸，试色时无需再生成几何。
import { assemble, count, fillHours } from './build.js';
import { worn } from './colors.js';
import { dress } from './designs.js';
import { DEGREES, follow, huesOf, whole } from './generate.js';
import { dice } from './kit.js';
import { legal } from './solve.js';
import { KIND } from '../codec/sphere.js';
import { latitudeOf } from '../codec/sphere-write.js';
import { watts } from '../view/sphere.js';

export const optionSphere = (draw, ball) => assemble([{ ...draw(ball.tint, ball.told), radius: 8000 }], KIND.layer);

export function layerOption(design, seed) {
  const raw = design.make(dice(seed * 7919 + 1), 90);
  if (!raw || !whole(raw) || legal(raw, 90)) return null;
  // 换进来的名画也留着原作的颜色，told（玩家点了配色、挑了壳的颜色）才跟着换
  const hues = huesOf(design.id, seed), draw = (palette, told) => dress(raw, worn(hues, palette, told))[0];
  return { choice: design.id, name: design.name, seed, draw };
}

/** 圆心到节点的距离和框架造价都跟半径变。用原球的轨道重新装配、计数，不能直接抄单层的蓝图。 */
export function replaceLayers(base, picks, absorb, previous = base) {
  if (!picks.size) return base;
  const swaps = new Map(), changes = {};
  const on = base.on.map((original, k) => {
    const { id } = base.sphere.layers[k], pick = picks.get(id);
    if (!pick) return original;
    const { draw, name, seed, choice } = pick;
    swaps.set(k, draw);
    changes[id] = { name, seed, choice, ...(pick.source && { source: pick.source }) };
    return { ...draw(base.tint, base.told), rot: original.rot, back: original.back, ratio: original.ratio };
  });
  const sphere = assemble(on.map((l, k) => ({ ...l, radius: base.sphere.layers[k].radius })), base.sphere.kind);
  const c = count(sphere), layers = c.layers.map((l) => ({ ...l, watts: watts(l.rockets, l.sails) }));
  const level = Math.ceil(latitudeOf(sphere.layers) / DEGREES), hours = fillHours(c, absorb);
  // 新图纸的面积、色块位置都变了，颜色 1/2/3 各自对应哪种色号沿用修改前的顺序。
  return follow({ ...base, ...c, layers, sphere, level, hours, on, changes, seen: new Map(), from: { ...base.from, swaps } }, previous);
}
