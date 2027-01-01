// 左栏的单层图案与右栏共用收藏。整球中没有独立编号的那一层，另记来源、种子和实际层号。
import { keyOf } from './likes.js';

export const layerKey = (parent, seed, layer) => `layer:${parent}:${seed}:${layer}`;

export function layerTarget(ball, layer) {
  const change = ball.changes?.[layer];
  if (change) {
    if (change.choice.startsWith('layer:')) return { layerKey: change.choice };
    return { id: change.choice, seed: change.seed };
  }
  if (ball.layers.length === 1) return ball;
  return { layerKey: layerKey(keyOf(ball), ball.seed, layer) };
}

// 只存选中层的参数，别的层的换图和壳纹都不带过来。独立图案的层号从 1 开始。
export function layerBookmark(ball, layer, original) {
  const target = layerTarget(ball, layer);
  if (target === ball) return { key: ball.layerKey ?? keyOf(ball), record: original };
  // DIY 来源层可以在装到别处以后取消收藏、再次收藏。它的原层号、配色和壳纹都留在来源快照里。
  const source = ball.changes?.[layer]?.source;
  if (target.layerKey && source) return { key: target.layerKey, record: source };
  const proto = ball.shellStyles?.[layer], single = target.layerKey == null;
  const record = single
    ? { id: target.id, seed: target.seed, palette: original.palette, ...(original.told && { told: true }), slots: original.slots, colors: original.colors,
        radius: ball.layers.find((l) => l.id === layer).radius }
    : { ...original, changes: undefined, sourceLayer: layer };
  record.shellStyles = proto == null ? {} : { [single ? 1 : layer]: proto };
  return { key: target.layerKey ?? keyOf(target), record };
}
