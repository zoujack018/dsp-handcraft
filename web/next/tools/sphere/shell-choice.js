/** 只给这次要复制的球层抽壳纹。随机层共用一款，手选的（包括游戏的 0 号）和预览都不动。 */
export function exportSphere(sphere, styles, only, random = Math.random) {
  let proto;
  const layers = sphere.layers.map((l) => {
    if ((only != null && l.id !== only) || styles?.[l.id] != null || !l.shells.length) return l;
    proto ??= Math.floor(random() * 7);
    return { ...l, shells: l.shells.map((s) => ({ ...s, proto })) };
  });
  return proto == null ? sphere : { ...sphere, layers };
}
