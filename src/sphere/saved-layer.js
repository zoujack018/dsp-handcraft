import { KIND } from '../codec/sphere.js';
import { latitudeOf } from '../codec/sphere-write.js';
import { ABSORB, assemble, count, fillHours } from './build.js';
import { worn } from './colors.js';
import { DEGREES, follow, layerPainter } from './generate.js';
import { holder } from './star.js';

/** 按游戏层号取一层。单独预览、复制用新球，装进别的球用 draw，半径和朝向由目标球决定。 */
export function layerDesign(base, layer, absorb = 3, radius) {
  const layers = base?.sphere?.layers;
  if (!Number.isInteger(layer) || !Array.isArray(layers) || !Number.isInteger(absorb) || ABSORB[absorb] == null) return null;
  const k = layers.findIndex((l) => l.id === layer), original = base.on?.[k];
  if (!original?.sheet || !base.tint || !base.from || !base.seen) return null;
  radius ??= layers[k].radius;
  if (!Number.isFinite(radius) || radius <= 0) return null;
  const paint = layerPainter(base, k), draw = (tint, told) => ({ ...paint(worn(base.hues, tint, told), told), ratio: 1 });
  const on = [{ ...original, back: false, ratio: 1 }];
  const sphere = assemble([{ ...on[0], radius }], KIND.layer);
  const c = count(sphere), level = Math.ceil(latitudeOf(sphere.layers) / DEGREES);
  const single = follow({
    id: base.id, seed: base.seed, palette: base.palette, ...(base.hues && { hues: base.hues }), ...(base.told && { told: true }), tint: base.tint, star: holder([radius]).name,
    level, cores: 0, on, sphere, ...c, layers: [{ ...c.layers[0], watts: c.watts }], hours: fillHours(c, absorb),
    from: { seed: base.from.seed, lat: base.from.lat, swaps: new Map([[0, draw]]) }, seen: new Map(),
  }, base);
  return { base: single, draw };
}
