// 收藏只存画法。重建后保留原图和换过的各层，仍可单独还原、继续调色。
import { bandArt, imageArt, textArt } from '../../../../src/sphere/art.js';
import { MERGED, PALETTES } from '../../../../src/sphere/colors.js';
import { DESIGNS } from '../../../../src/sphere/designs.js';
import { hoop, recolor, ring, suggest } from '../../../../src/sphere/generate.js';
import { resize } from '../../../../src/sphere/resize.js';
import { GAP, SIZE } from '../../../../src/sphere/reach.js';
import { layerOption, replaceLayers } from '../../../../src/sphere/replace.js';
import { WORDY } from '../../../../src/sphere/ribbon.js';
import { rolled, STRIPS, TIMES, WIDE } from '../../../../src/sphere/strips.js';
import { cloud, SWARMS } from '../../../../src/sphere/swarm.js';
import { layerDesign } from '../../../../src/sphere/saved-layer.js';
import { layerKey } from './layer-bookmark.js';
import { keyOf } from './likes.js';

const LEVEL = 6, ABSORB = 3;
const between = (n, [lo, hi]) => Number.isSafeInteger(n) && n >= lo && n <= hi;
const seedOf = (n) => Number.isSafeInteger(n) && n >= 0;
const picture = (p) => p?.w > 0 && p.h > 0 && p.data?.length === p.w * p.h * 4;
const design = (id) => DESIGNS.find((d) => d.id === id);

function original(kind, r, legacy) {
  const { id, palette, batch = 1, form, text, shots } = r;
  const opts = { id, palette, level: LEVEL, absorb: ABSORB }, size = form?.size ?? null, gap = form?.gap ?? 0;
  if ((size !== null && !between(size, SIZE)) || !between(gap, GAP)) return null;
  if (kind === 'ball') {
    const d = design(id);
    if (!d) return null;
    // 推荐、单层、多层用的是同一批图纸，分类由图案和种子决定。旧收藏没有种子，可再试几批。
    for (let i = 0; i < (legacy ? 5 : 1); i++) {
      const seed = r.seed ?? (batch + i) * 101 + 1;
      let base = suggest({ ...opts, seed, kind: 'one' });
      if (base.miss === 'kind') base = suggest({ ...opts, seed, kind: 'many' });
      if (!base.miss) return { name: d.name, base: resize(base, size, ABSORB, gap) };
    }
    return null;
  }
  const { half = 15, radius = kind === 'sail' ? 13000 : 8000, sails = 1e5, times, seed = r.seed ?? batch } = form ?? {};
  if (!seedOf(seed) || !between(radius, [kind === 'sail' ? 6000 : 4000, 60000])) return null;
  if (kind === 'sail') {
    if (!Object.hasOwn(SWARMS, id) || !between(sails, [1000, 1e6])) return null;
    return { name: SWARMS[id].name, base: cloud({ id, seed, palette, radius, sails }) };
  }
  if (kind === 'band') {
    if (!Object.hasOwn(STRIPS, id) || !between(half, WIDE)) return null;
    const n = times?.[id] ?? rolled(id, half, seed);
    if (!between(n, TIMES)) return null;
    return { name: STRIPS[id].name, base: ring({ id, n, palette, half, radius, absorb: ABSORB }) };
  }
  let list;
  if (shots && [shots.front, shots.back, shots.wide].every(picture)) list = imageArt(shots);
  else if (text && picture(text.line) && picture(text.block)) list = [...bandArt(text), ...textArt(text)];
  else return null;
  const a = list.find((item) => item.name === id);
  if (!a || (a.make && !between(half, WORDY))) return null;
  // 写字的窄带每批只出一次。hoop 不返回 seed，照出球时的批号重算。
  const ownSeed = r.seed ?? batch * 101;
  if (a.make) return { name: id, way: a.way, base: hoop({ id, palette, half, radius, seed: ownSeed, draw: (dice, angle) => a.make(dice, angle, batch), absorb: ABSORB }) };
  const base = suggest({ ...opts, seed: ownSeed, draw: a.draw });
  return { name: id, way: a.way, base: base.miss ? base : resize(base, size, ABSORB, gap) };
}

// 从原设计按游戏层号取图。只接受原始设计，不沿着换层记录递归读取收藏。
function restoreLayer(key, r) {
  if (!r || !seedOf(r.seed) || !between(r.sourceLayer, [1, 10]) || r.changes) return null;
  const parent = keyOf({ id: r.id });
  if (!parent || layerKey(parent, r.seed, r.sourceLayer) !== key) return null;
  const source = restore({ key: parent, record: r });
  if (!source) return null;
  const result = layerDesign(source.base, r.sourceLayer, ABSORB);
  if (!result) return null;
  const proto = source.shellStyles[r.sourceLayer];
  return {
    ...result, name: `${source.name} · ${r.sourceLayer}`, layerKey: key,
    shellStyles: proto == null ? {} : { 1: proto },
  };
}
export function layerFromBookmark(key, record) {
  const got = restoreLayer(key, record);
  if (!got) return null;
  return { choice: key, name: got.name, seed: record.seed, source: record, draw: got.draw };
}

/** key 和 record 来自本地收藏；旧版只有 key，缺少字或图的定制无法复原。 */
export function restore(item) {
  try {
    const { key, record } = item;
    if (key.startsWith('layer:')) return restoreLayer(key, record);
    const match = /^(ball|band|sail|own):([a-z0-9_-]{1,20})$/.exec(key);
    if (!match) return null;
    const [, kind, id] = match, saved = record ?? { id, palette: 'cyberpunk' };
    // 并掉的配色，旧收藏用留下的那套
    const r = { ...saved, palette: Object.hasOwn(MERGED, saved.palette) ? MERGED[saved.palette] : saved.palette };
    if (keyOf({ id: r.id, band: kind === 'band', rings: kind === 'sail' }) !== key || !Object.hasOwn(PALETTES, r.palette)) return null;
    if ((r.seed != null && !seedOf(r.seed)) || (r.batch != null && !seedOf(r.batch))) return null;
    const got = original(kind, r, record == null);
    if (!got?.base || got.base.miss) return null;
    let { base } = got;
    const { colors = [], slots, shellStyles = {}, changes = {} } = r;
    // 名画平时是原作的颜色；玩家点过配色的（told，底下不是 art）照点的那套，以后「还原」也回到那套
    const from = base.hues && r.told && !r.art ? r.palette : null;
    if (!Array.isArray(colors) || colors.length > 4 || !colors.every((c) => c == null || (Array.isArray(c) && c.length === 3 && c.every((v) => between(v, [0, 255]))))) return null;
    if (slots && !base.rings) {
      if (!Array.isArray(slots) || slots.length !== 3 || ![0, 1, 2].every((n) => slots.includes(n))) return null;
      base.from.order = new Map([[(from ? null : base.hues) ?? PALETTES[r.palette], slots]]);
    }
    if (from || colors.some(Boolean)) base = recolor(base, from, colors);
    if (from) { const { hues: _, ...rest } = base; base = rest; }
    if (r.told) base = { ...base, told: true };
    if (r.radius != null) {
      if (kind !== 'ball' || base.layers.length !== 1 || !between(r.radius, [1, 60000])) return null;
      base = layerDesign(base, 1, ABSORB, r.radius).base;
    }
    const ids = new Set(base.layers.map((l) => String(l.id))), picks = new Map();
    for (const [layer, proto] of Object.entries(shellStyles)) if (!ids.has(layer) || !between(proto, [0, 6])) return null;
    for (const [layer, change] of Object.entries(changes)) {
      if (!ids.has(layer) || !seedOf(change.seed)) return null;
      const d = design(change.choice);
      const pick = d ? layerOption(d, change.seed) : change.choice?.startsWith('layer:') && layerFromBookmark(change.choice, change.source);
      if (!pick) return null;
      picks.set(Number(layer), pick);
    }
    const mixed = picks.size ? replaceLayers(base, picks, ABSORB) : null;
    return { name: got.name, way: got.way, base, mixed, picks, shellStyles: { ...shellStyles } };
  } catch {
    // 损坏的本地记录跳过，不影响其余收藏。
    return null;
  }
}
