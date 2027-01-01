// 玩家给一个目标，回能贴的戴森球：挑作品、换种子、定大小，一层装不下就往里加芯
import { bare as sketch, DESIGNS, draft, dress } from './designs.js';
import { baseOf, custom, PALETTES, painter, quiet } from './colors.js';
import { brighten, cells, shellLift } from './paint.js';
import { dice, plain } from './kit.js';
import * as M from './motifs.js';
import { awayFrom, capped, fit, LAYER_GAP, legal, MAX_LAYERS, OVER, radii, rough, settle, sizeRange, wattsOf } from './solve.js';
import { assemble, count, fillHours, flip, measure } from './build.js';
import { band, dressed, STRIPS } from './strips.js';
import { cloudShades, recloud } from './swarm.js';
import { holder, STARS } from './star.js';
import { KIND } from '../codec/sphere.js';
import { Sheet } from './sheet.js';
import { at, latOf } from './vec.js';
import { latitudeOf, writeSphere } from '../codec/sphere-write.js';

/** 应力系统一级抬 15 度，最高 6 级 */
export const DEGREES = 15;
const { SOLIDS, geodesic } = M.meshes;
const cores = new Map(), coreColors = (p, from) => painter(quiet(p), { way: 'up', from });
/** 经纬格的球，两头各盖一块：节点少，15 度的口也封得上（75 度起） */
function globe(n = 14) {
  const s = new Sheet(), lats = [-75, -50, -25, 0, 25, 50, 75], p = (k, i) => at(lats[k], (i * 360) / n), all = Array.from({ length: n }, (_, i) => i);
  for (let k = 0; k < 6; k++) for (const i of all) s.face([p(k, i), p(k, i + 1), p(k + 1, i + 1), p(k + 1, i)], { color: 0, line: 'line', euler: true });
  for (const k of [0, 6]) s.face(all.map((i) => p(k, i)), { color: 0, line: 'line', euler: true });
  return s;
}
/** 一整个实心球（4 级以下两头开口）：放在里面补电 */
function core(lat) {
  if (!cores.has(lat)) cores.set(lat, lat ? plain(lat === 90 ? M.tiles({ mesh: geodesic(SOLIDS.icosa(), 2), lat }) : lat === 75 ? globe() : M.lattice({ n: 12, lats: M.evenRows(lat, M.rowsFor(12, lat, 1.1)) }), lat) : null);
  return cores.get(lat);
}
/** 有原作的，平时画原作的哪一套颜色（没有原作的是 undefined） */
export const huesOf = (id, seed) => { const all = DESIGNS.find((d) => d.id === id)?.hues; return all?.[Math.floor(seed / 101) % all.length]; };
/** 一层的壳盖住球面的几成 */
const cover = ({ sheet }) => (sheet.measured ??= measure(sheet)).shells.reduce((a, s) => a + s.area, 0) / (4 * Math.PI);
/** 里面看得穿吗：最里一层盖不满球面的八成 */
const airy = (layers) => cover(layers.reduce((a, b) => (b.ratio < a.ratio ? b : a))) < 0.8;
/** 一整层就把全球盖满的（单层全球），别的都算多层 */
export const whole = (layers) => layers.length === 1 && cover(layers[0]) > 0.9;

/** 电多出这么多还行（火箭比帆贵得多，为了少发一点电多加一层不划算）；材料用到这么多就算用上了 */
const LOOSE = 1.35, SPARE = 0.93;
/** 补的小球是最里一层的几成大 */
const RATIOS = [0.9, 0.8, 0.7, 0.6, 0.5, 0.35], SMALL = [0.6, 0.5, 0.42, 0.35, 0.7, 0.8];

/**
 * 出一颗球。{ id 哪件作品, seed, palette 调色板的名字, level 应力系统几级, goal, star }（goal、star 见 solve.js 的 fit）。
 * kind：'one' 只要单层全球的（就这一层，不往里加芯，写成单层的蓝图），'many' 只要多层的；作品不是这一类就回 miss: 'kind'。
 * draw：不用现成的作品，自己给一份 (骰子, 多少度) => 图纸（写字、放图，art.js）。
 * 回 { id, seed, palette, level 贴之前要几级, sphere, rockets, sails, watts, hours, full, layers, cores 加了几层芯 }；做不出来回 { miss, at }
 */
export function make({ id, seed, palette, level, goal, star, kind = null, draw = null }) {
  const lat = level * DEGREES, hues = draw ? undefined : huesOf(id, seed), colors = hues ?? PALETTES[palette], own = draw?.(dice(seed * 7919 + 1), lat), base = draw ? own && dress(own, colors) : draft(id, seed, lat, colors);
  if (!base) return { miss: 'draft' };
  if (kind && whole(base) !== (kind === 'one')) return { miss: 'kind' };
  if (legal(base, lat)) return { miss: 'rules' };
  const put = (on, ratio) => { const from = on.length - base.length + 1; return [{ ratio, rot: [0, 0, 0, 1], sheet: core(lat), core: from, colors: coreColors(colors, from) }, ...on]; };
  const inner = (on) => Math.min(...on.map((l) => l.ratio)), bare = kind === 'one' || DESIGNS.find((d) => d.id === id && !draw)?.bare, room = () => !bare && layers.length < MAX_LAYERS && core(lat), open = airy(base), most = capped(goal), size = (on) => fit(on, goal, star, lat);
  // 要多层的，作品自己只有一层又盖不满：里面先补一个小球
  let layers = kind === 'many' && base.length === 1 && core(lat) ? put(base, inner(base) * (open ? 0.62 : 0.8)) : base, got = size(layers);
  // 一层装不下、材料还剩一截：往里加芯
  for (let k = 1 + layers.length - base.length; (got.miss === 'small' || (most && got.full < SPARE)) && room(); k++) {
    const next = put(layers, inner(layers) * (k > 1 ? 0.93 : open ? 0.62 : 0.8)), c = size(next);
    if (c.miss === 'big' || (c.miss && !got.miss) || c.full <= got.full || c.at <= got.at) break;
    layers = next; got = c;
  }
  // 加满十层还不够：外面放到最大，里面隔 1000 米一层挤紧
  if (got.miss === 'small' && !bare && core(lat) && base.length < MAX_LAYERS) {
    let top = sizeRange(base, star)[1], on = base;
    for (let i = 0; i < 60 && !radii(base, top, star); i++) top *= 0.98;
    const away = awayFrom(star), full = () => rough(on, top, goal, star) ?? 0;
    for (let r = Math.min(...(radii(base, top, star) ?? [0])); full() < 1.002 && on.length < MAX_LAYERS;) {
      r -= LAYER_GAP + 5;
      if (star.planet && Math.abs(star.planet - r) < away) r = star.planet - away - 1;
      if (r < star.min) break;
      on = put(on, r / top);
    }
    const c = size(on);
    if (c.miss !== 'small' && c.miss !== 'big') { got = c; layers = on; } else got.at = Math.max(got.at, full());
  }
  // 正好要行星轨道那么大的放不了，跳到外面去电就多出一大截（材料有上限的则剩一大截）：留在里面，中间补一个小球
  const off = (at) => Math.abs(at - 1);
  if (room() && (got.miss === 'big' || got.full > 1.12 || (most && got.full < SPARE)) && !(rough(layers, sizeRange(layers, star)[0], goal, star) > 1)) {
    let pick = null;
    for (let on = layers, i = 0; !pick && i < 3 && on.length < MAX_LAYERS; on = put(on, inner(on) * 0.85), i++) for (const k of open ? SMALL : RATIOS) {
      const more = put(on, inner(on) * k), at = settle(more, goal, star)?.full ?? OVER;
      if (off(at) < off(pick?.at ?? OVER) - 0.01) pick = { on: more, at };
      if (pick && off(pick.at) < 0.02) break;
    }
    if (pick && (got.miss || off(pick.at) < off(got.full))) { const c = size(pick.on); if (got.miss ? c.miss !== 'big' : !c.miss && off(c.full) < off(got.full) && (most || got.full > LOOSE || c.rockets < got.rockets * 1.1)) { got = c; layers = pick.on; } }
  }
  // 来不及吸满：再分两层，每个节点分到的帆就少了
  for (let k = 0; k < 3 && got.miss === 'slow' && got.at < goal.hours * 3 && room(); k++) { const next = put(layers, inner(layers) * 0.85), c = size(next); if (c.miss && !(c.miss === 'slow' && c.at < got.at)) break; layers = next; got = c; }
  if (got.miss) return got;
  if (kind === 'one') got.sphere.kind = KIND.layer;
  return { id, seed, palette, ...(hues && { hues }), level: Math.ceil(latitudeOf(got.sphere.layers) / DEGREES), cores: layers.length - base.length, from: { draw, lat, seed }, tint: colors, seen: new Map(), ...got };
}
/** 摆不开的换到大一点的恒星上（A 型起），光度照样按 1 算，由页面去乘 */
const PLACES = ['birth', 'A'].map((id) => ({ ...STARS.find((s) => s.id === id), luminosity: 1 }));
/** 不问玩家要多大：先照 30 GW 出，放不下就照放得下的往小里试。opts 照 make，不用给 goal 和 star。多带一个 star，照哪颗星算的 */
export function suggest({ absorb = 0, kind = null, ...opts }) {
  let c = null;
  for (const star of PLACES) for (let gw = 30, k = 0; k < 8; k++) {
    c = make({ ...opts, kind, star, goal: { watts: gw * 1e9, absorb } });
    if (!c.miss) return { ...c, star: star.name };
    if (c.miss === 'kind' || c.miss === 'draft' || c.miss === 'rules') return c;
    // 单层的正好要行星轨道那么大：小一点，留在里面
    if (kind === 'one' && c.miss === 'big') { gw *= 0.85; continue; }
    if (c.miss !== 'small' || !c.at) break;
    gw *= Math.min(0.9, c.at * 0.97);
  }
  return c;
}
/** 只有一层、半径定好了的窄带。draw 同 make，画的要在上下各 half 度里；画不成回 null。回的东西和 make 一样 */
export function hoop({ id, draw, seed = 0, half, radius, palette, hues, absorb = 0 }) {
  const from = { draw, lat: half, seed }, tint = hues ?? PALETTES[palette], base = draw(dice(seed * 7919 + 1), half);
  if (!base) return null;
  const on = dress(base, tint), sphere = assemble(on.map((l) => ({ ...l, radius })), KIND.layer), c = count(sphere), lit = (l) => ({ ...l, watts: wattsOf(l.rockets, l.sails, PLACES[0]) });
  return { id, band: true, star: holder([radius]).name, palette, ...(hues && { hues }), level: Math.ceil(latitudeOf(sphere.layers) / DEGREES), from, tint, seen: new Map(), on, sphere, ...lit(c), hours: fillHours(c, absorb), layers: c.layers.map(lit) };
}
/** 花样的窄带（strips.js）：一圈 n 格、上下各 half 度、半径多大。另带 n 真用了几格 */
export function ring({ id, n, ...more }) {
  const got = band(id, n, more.half), { hues } = STRIPS[id];
  return got && { ...hoop({ ...more, id, hues: hues && { ...hues, real: true }, draw: () => [{ ratio: 1, sheet: got.sheet, ...dressed(id, got.n, more.half) }] }), n: got.n };
}
/** 一块壳从纬度几度到几度：绕着极点围一圈的，一直盖到极点 */
const reach = (sheet, s) => {
  const at = s.nodes.map((n) => sheet.nodes[n].p), y = at.map(latOf), lon = at.map((p) => Math.atan2(p[2], p[0])), step = (d) => d - 2 * Math.PI * Math.round(d / (2 * Math.PI));
  const round = Math.abs(lon.reduce((a, x, i) => a + step(lon[(i + 1) % lon.length] - x), 0)) > Math.PI, up = y.reduce((a, b) => a + b, 0) > 0;
  return [round && !up ? -91 : Math.min(...y), round && up ? 91 : Math.max(...y)];
};
/** 每个颜色上了多大一片：[[颜色, 面积], …]。逐格涂的一格一格算（壳铺不到的纬度不算），没有壳的层看框架有多长 */
const patches = ({ sphere, on }) => sphere.layers.flatMap((l, i) => {
  const { sheet } = on[i], m = (sheet.measured ??= measure(sheet)), size = l.radius ** 2;
  if (!l.shells.length) return l.frames.map((f, k) => [f.color, size * m.turns[k] * 0.01]);
  if (!l.cells) return l.shells.map((s, k) => [s.color, size * m.shells[k].area]);
  const [low, high] = (sheet.span ??= sheet.shells.reduce(([a, b], s) => { const [c, d] = reach(sheet, s); return [Math.min(a, c), Math.max(b, d)]; }, [90, -90])), all = cells(), one = (size * 4 * Math.PI) / all.length, way = l.back ? -1 : 1;
  return all.map(({ lat }, k) => [l.cells[k] ?? EDGE, l.cells[k] && lat * way > low && lat * way < high ? one : 0]);
});
/** 框架和节点的颜色；节点只在没有框架用这个颜色时才算数 */
const edges = ({ sphere, on }) => sphere.layers.flatMap((l, i) => (l.shells.length || !l.frames.length ? [...l.frames.map((f, k) => [f.color, l.radius * on[i].sheet.measured.turns[k]]), ...l.nodes.map((n) => [n.color, 1e-6])] : []));
const TRY = [[200, 60, 40], [60, 190, 90], [50, 80, 210]], OTHER = [[90, 200, 220], [220, 120, 200], [230, 210, 60]], EDGE = [9, 9, 9], key = (c) => String(c.slice(0, 3)), is = (c, t) => key(c) === String(t);
/** 一堆 [颜色, 面积] 里占得最多的颜色 */
function mostly(list) { const all = new Map(); for (const [c, a] of list) all.set(key(c), (all.get(key(c)) ?? 0) + a); return [...all].reduce((a, x) => (x[1] > (a?.[1] ?? 0) ? x : a), null)?.[0].split(',').map(Number) ?? null; }
/** 真用框架颜色的那几条：窄带写字的竖框架染成底色（dyed），不算；别的都算 */
const framed = (c, p, all) => { if (!c.on.some((l) => l.dyed)) return all; const [a, b] = [EDGE, OTHER[0]].map((line) => edges(paint(c, { ...p, line }, true))), on = all.filter((i) => key(a[i][0]) !== key(b[i][0])); return on.length ? on : all; };
/**
 * 玩家挑的颜色 1、2、3 各上哪个色号：这颗球上面积最大的是颜色 1，其次颜色 2，最小的是颜色 3；颜色 4 是框架和节点。
 * 三个色号轮流换一种颜色，看多大一片跟着变（当作玩家点名要的：换进来的名画点名了才换色）。each 是各占几成，moves 是能换颜色的占几成（行星、西瓜这些颜色是写死的），
 * where 是哪几片正好是这个色号（别的是混出来的），line 是哪几条框架用颜色 4。底下那套配色不同，图案的摆法也不同，各记各的。
 * 次序定过一次就跟着这颗球：重新裁图、腰带拖窄了面积会变，玩家挑的颜色不能因此跑到别处去
 */
export function slots(c, p = baseOf(c.tint)) {
  if (c.seen.has(p)) return c.seen.get(p);
  const look = (tones) => paint(c, custom(p, tones, EDGE), true), first = look(TRY), was = patches(first), all = was.reduce((a, x) => a + x[1], 0) || 1, share = (at) => at.reduce((a, i) => a + was[i][1], 0) / all;
  const moved = (t) => { const now = patches(look(t)); return was.flatMap((x, i) => (x[1] && key(x[0]) !== key(now[i][0]) ? [i] : [])); };
  const hits = TRY.map((_, k) => moved(TRY.map((x, i) => (i === k ? OTHER[i] : x)))), each = hits.map(share), pure = hits.map((at, k) => at.filter((i) => is(was[i][0], TRY[k])));
  const out = { order: c.from.order?.get(p) ?? [0, 1, 2].sort((a, b) => each[b] - each[a]), each, moves: share(moved(OTHER)), where: pure, line: framed(c, p, edges(first).flatMap((x, i) => (is(x[0], EDGE) ? [i] : []))) };
  c.seen.set(p, out);
  return out;
}
/** 这颗球现在的颜色 1、2、3 和框架各是什么颜色（用不上的是 null），能换颜色的占几成：{ shown: [r, g, b] × 4, moves } */
export function shades(c) {
  if (c.rings) return cloudShades(c);
  const { order, each, where, line, moves } = slots(c), now = patches(c), lines = edges(c);
  return { shown: [...order.map((k) => (each[k] ? mostly(where[k].map((i) => now[i])) ?? c.tint.tones[k] : null)), mostly(line.map((i) => lines[i]))], moves };
}
/** 同一颗球换颜色，形状、大小、火箭和帆都不变。from 换成哪一套现成的（不给就是它自己那套），colors 玩家挑的 [颜色 1, 2, 3, 框架]，没挑的写 null、保持原样 */
export function recolor(c, from = null, colors = []) {
  if (c.rings) return recloud(c, from, colors);
  const { tint, told } = tintFor(c, from, colors);
  return paint(c, tint, told);
}
/** 换颜色用的调色板：{ tint, told 壳的颜色是不是玩家点名要的 } */
export function tintFor(c, from = null, colors = []) {
  const p = from ? PALETTES[from] : c.hues ?? PALETTES[c.palette];
  if (!colors.some(Boolean)) return { tint: p, told: !!from };
  const tones = [null, null, null];
  slots(c, p).order.forEach((slot, i) => { tones[slot] = colors[i] ?? null; });
  return { tint: custom(p, tones, colors[3] ?? null), told: !!from || !!c.told || tones.some(Boolean) }; // 原来就点过名的（c.told），只改框架也还算
}
const paintedDraft = (id, { draw, lat, seed }, tint) => draw ? dress(draw(dice(seed * 7919 + 1), lat), tint) : draft(id, seed, lat, tint);
function paintedLayer(l, tint, swap, original, told) {
  // 换了图案的层（包括补在里面的芯），用新图案自己的上色方法。
  if (l.core && !swap) return { ...l, colors: coreColors(tint, l.core) };
  const source = swap ? swap(tint, told) : original();
  return { ...l, colors: source.colors, cells: source.cells };
}
/** 没上色的图纸一颗球画一遍：拆成一层一层以后，每层换颜色只涂自己那层 */
const sketches = new WeakMap();
const sketchOf = (id, from) => { if (!sketches.has(from)) sketches.set(from, from.draw ? from.draw(dice(from.seed * 7919 + 1), from.lat) : sketch(id, from.seed, from.lat)); return sketches.get(from); };
/** 单独收藏一层：补的芯都在图纸前面，倒着数就能找回原图。只留下这一层和它的画法。 */
export function layerPainter({ id, from, on }, k) {
  const l = on[k], offset = k - on.length, swap = from.swaps?.get(k);
  return (tint, told) => paintedLayer(l, tint, swap, () => dress([sketchOf(id, from).at(offset)], tint)[0], told);
}
/** told：壳的颜色是玩家点名要的（只挑了框架的不算），跟着球走：换进来的名画、存进收藏的都要知道 */
function paint(c, tint, told = false) {
  let base;
  const on = c.on.map((l, k) => paintedLayer(l, tint, c.from.swaps?.get(k), () => (base ??= paintedDraft(c.id, c.from, tint)).at(k - c.on.length), told));
  const { told: _, ...rest } = c;
  return { ...rest, ...(told && { told }), tint, on, sphere: assemble(on.map((l, k) => ({ ...l, radius: c.sphere.layers[k].radius })), c.sphere.kind) };
}
/** 同一颗球换一张画（重新裁了图）：形状、大小、颜色都不变 */
export const redraw = (c, draw) => paint({ ...c, seen: new Map(), from: { ...c.from, draw, order: orders(c) } }, c.tint);
/** 这颗球定过的颜色次序：哪一套配色底下，颜色 1、2、3 各是哪个色号 */
const orders = (c) => new Map([...(c.from.order ?? []), ...[...c.seen].map(([p, o]) => [p, o.order])]);
/** 拖着滑杆重做的 c，颜色次序跟着原来那颗 was */
export const follow = (c, was) => { c.from.order = orders(was); return c; };
/**
 * 写成蓝图。only 是单抄一层：层号，种类 1，半径照玩家选的那层。
 * 写进去的壳色调亮：逐格涂的照 paint.js 的 brighten，整块上色的照 shellLift（按整颗球的颜色定，单抄一层也一样亮）。网页上画的不变
 */
export function textOf({ sphere }, { only = null, ...opts } = {}) {
  const lift = shellLift(sphere.layers);
  // 单抄一层不带朝向，反着转的翻回来写，不然贴进去图案是倒的
  const layers = sphere.layers.filter((l) => only == null || l.id === only).map((l) => (only != null && l.back ? flip(l) : l)).map((l) => ({ ...l, cells: l.cells && l.cells.map(brighten), shells: l.shells.map((s) => ({ ...s, color: lift(s.color) })) }));
  return writeSphere({ ...sphere, ...(only == null ? {} : { kind: KIND.layer }), layers }, opts);
}

/** 一直往下出：每件作品轮着来，种子一直往上加。ids 不给就是这一级画得出来的全部 */
export function* generate({ ids, level, seed = 1, palettes = Object.keys(PALETTES), goal, star }) {
  const all = DESIGNS.filter((d) => (!ids || ids.includes(d.id)) && d.lat <= level * DEGREES);
  for (let n = 0; all.length; n++) {
    const id = all[n % all.length].id, s = seed + Math.floor(n / all.length);
    yield make({ id, seed: s, palette: palettes[(n * 7 + s * 3) % palettes.length], level, goal, star });
  }
}
