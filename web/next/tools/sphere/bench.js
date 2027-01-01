// DIY 的拼装台（用户 2026/12/31：「1 和 3 合起来」，一层一层叠、在球上摆小件）。拼了什么记成一份纯数据 s，每一下都回新的一份，旧的不动，好撤销、好存。
// s = { rows: [一层], sail: 戴森云的来源 | null, next: 下一个编号 }
// 一层 = { key, r 半径, lean 倾斜几度, to 朝哪边倾, back 反着转, proto 壳纹（null 导出时随机）, paint: { from, colors } 改过的颜色, src 从哪颗球拆的哪一层 | items 摆在这一层的小件 }
// src = { key, record 收藏那种画法（restore.js 的 restore 认）, layer 第几层 }；小件 = { key, el, palette, lat, lon, turn, scale, times 一圈几个, mirror, paint }
import { assemble, count, measure } from '../../../../src/sphere/build.js';
import { PALETTES } from '../../../../src/sphere/colors.js';
import { ELEMENT, partOf, plainBall, soloOf } from '../../../../src/sphere/elements.js';
import { recolor, shades, slots, textOf } from '../../../../src/sphere/generate.js';
import { drop, join, seat } from '../../../../src/sphere/pieces.js';
import { layerDesign } from '../../../../src/sphere/saved-layer.js';
import { holder } from '../../../../src/sphere/star.js';
import { chain, latOf, lonOf, RAD } from '../../../../src/sphere/vec.js';
import { KIND } from '../../../../src/codec/sphere.js';
import { latitudeOf } from '../../../../src/codec/sphere-write.js';
import { watts } from '../../../../src/view/sphere.js';
import { inward } from './aim.js';
import { restore } from './restore.js';
import { exportSphere } from './shell-choice.js';

/** 最多几层、最近隔多远、新开一层隔多远、半径最小最大（米）、小件一圈最多几个 */
export const MOST = 10, GAP = 1000, STEP = 1200, LOW = 4000, HIGH = 60000, TIMES = 12;
export const NONE = { from: null, colors: [null, null, null, null] };
const ABSORB = 3, UP = [0, 0, 0, 1], OVER = [1, 0, 0, 0];
export const blank = () => ({ rows: [], sail: null, next: 1 });
/** 按对象记住算过的：每一下只有动到的那层是新的，别的都不用重算 */
const once = (f) => { const kept = new WeakMap(); return (o) => { if (!kept.has(o)) kept.set(o, f(o)); return kept.get(o); }; };

// ---------- 来源 ----------

/** 一条收藏 → 重建好的球。旧收藏没有画法，记下重建出来的种子，以后都是同一颗 */
const opened = new WeakMap();
export function open(item) {
  if (item.key === 'plain') return { name: '素球', base: plainBall(item.record.palette), shellStyles: {} };
  if (!opened.has(item.record)) opened.set(item.record, restore(item));
  return opened.get(item.record);
}
/** 旧收藏补上画法，认不出来的回 null */
export function known({ key, record }) {
  if (record) return { key, record };
  const base = restore({ key, record: null })?.base;
  return base ? { key, record: { id: base.id, seed: base.seed, palette: base.palette } } : null;
}
/** 一条收藏拆成一层一层，从外到里：[一层]，戴森云的回 { sail }。拼好存下来的（record.bench）原样拿出来 */
export function pieces(item) {
  if (item.record.bench) return { ...item.record.bench, rows: ranked(item.record.bench) };
  const it = open(item), c = it?.mixed ?? it?.base;
  if (!c) return null;
  if (c.rings) return { rows: [], sail: item };
  const rows = c.sphere.layers.map((l) => ({ r: l.radius, lean: 0, to: 0, back: !!l.back, proto: it.shellStyles[l.id] ?? null, paint: NONE, src: { ...item, layer: l.id } }));
  return { rows: rows.sort((a, b) => b.r - a.r), sail: null };
}
/** 这一层自己的颜色 */
const unit = once((src) => { const it = open(src); return { name: it.name, c: src.key === 'plain' ? it.base : layerDesign(it.mixed ?? it.base, src.layer, ABSORB).base }; });
export const nameOf = (row) => (row.items ? '小件' : unit(row.src).name);
/** 颜色 1、2、3 各是哪一种，照没拆开时整颗球的次序：没选中哪一层就一起换，才和浏览里一样 */
function inOrder({ src, paint: { from } }) {
  const { c } = unit(src), it = open(src), all = it.mixed ?? it.base, p = from ? PALETTES[from] : c.hues ?? PALETTES[c.palette];
  if (all.layers?.length > 1 && !c.from.order.has(p)) c.from.order.set(p, slots(all, p).order);
}
/** 玩家改的颜色盖在收藏时自己挑过的上面，没再改的那几种照收藏的 */
const over = (record, { from, colors }) => { const mine = from ? [] : record.colors ?? []; return colors.map((x, i) => x ?? mine[i] ?? null); };
/** 上好玩家改的颜色。一层只留最近三种，涂色多的球一种就要十几 MB */
const dyed = new WeakMap();
function colored({ src, paint }) {
  const { c } = unit(src), { from, colors } = paint;
  if (!from && !colors.some(Boolean)) return c;
  if (!dyed.has(src)) dyed.set(src, new Map());
  const by = dyed.get(src);
  if (!by.has(paint)) {
    if (colors.some(Boolean)) inOrder({ src, paint });
    if (by.size > 2) by.delete(by.keys().next().value);
    by.set(paint, recolor(c, from, over(src.record, paint)));
  }
  return by.get(paint);
}
/** 戴森云，上好玩家改的颜色 */
const cloudOf = once((sail) => { const { base } = open(sail), { from, colors } = sail.paint ?? NONE; return from || colors.some(Boolean) ? recolor(base, from, over(sail.record, { from, colors })) : base; });

// ---------- 小件 ----------

const partIn = (it) => partOf(it.el, it.palette, it.paint), seats = new WeakMap();
/** 这一件摆好的几份 */
export function seatsOf(it) { if (!seats.has(it)) seats.set(it, seat(partIn(it), it).at ?? []); return seats.get(it); }
const besides = (row, key = null) => row.items.flatMap((x) => (x.key === key ? [] : seatsOf(x)));
/** 换个样子摆：碰着别的、画不成的回 { miss } */
function fits(row, it, was = null) {
  const got = seat(partIn(it), it, besides(row, it.key), was && seatsOf(was)[0]);
  if (got.at) seats.set(it, got.at);
  return got;
}
/** 一圈最多放几个：都是同一件转过去的，只看第一个碰不碰得到第二个 */
export function mostOf(it) { const [one] = seatsOf(it), part = partIn(it); let n = TIMES; while (n > 1 && one && seat(part, { ...it, times: 1, lon: it.lon + 360 / n }, [one], one).miss) n--; return n; }
/** 小件并成的一层，只留最近用过的：撤销记着几十步，每步都留一层要占上百 MB。多过层数上限，手上这颗的不会被挤掉 */
const lays = new Map();
function laid(items) {
  const got = lays.get(items) ?? { rot: UP, ...join(items.flatMap(seatsOf)) };
  lays.delete(items); lays.set(items, got);
  if (lays.size > MOST * 2) lays.delete(lays.keys().next().value);
  return got;
}

// ---------- 拼成一颗 ----------

const onOf = (row) => (row.items ? laid(row.items) : colored(row).on[0]);
/** 倾斜 lean 度，朝经度 to 那边倒 */
export const leaning = (to, lean) => { const a = to * RAD, h = (lean / 2) * RAD; return [Math.sin(h) * Math.cos(a), 0, Math.sin(h) * Math.sin(a), Math.cos(h)]; };
const facing = (row, on) => { const q = row.lean ? chain(leaning(row.to, row.lean), on.rot ?? UP) : on.rot ?? UP; return row.back ? chain(q, OVER) : q; };
const cover = once((sheet) => (sheet.measured ??= measure(sheet)).shells.reduce((a, s) => a + s.area, 0) / (4 * Math.PI));
/** 这一层盖不盖得住里面 */
export const solid = (row) => !row.items && cover(unit(row.src).c.on[0].sheet) > 0.9;
let stamps = 0;
/** 装好的一层，朝向和层号另外写。stamp 一样就是一模一样，网页不用重画 */
const ready = new WeakMap();
function built(row) {
  const on = onOf(row), key = `${row.r},${row.back},${row.proto}`;
  if (!ready.has(on)) ready.set(on, new Map());
  const by = ready.get(on);
  if (!by.has(key)) {
    if (by.size > 3) by.clear();
    const [l] = assemble([{ ...on, rot: UP, radius: row.r, back: row.back }], KIND.layer).layers;
    by.set(key, { stamp: ++stamps, layer: row.proto == null ? l : { ...l, shells: l.shells.map((s) => ({ ...s, proto: row.proto })) } });
  }
  return by.get(key);
}
const counted = (b) => (b.count ??= count({ layers: [b.layer] }).layers[0]);
const upright = (q) => Math.abs(q[3]) > 1 - 1e-9;
/** 从外到里。层号照这个排 */
export const ranked = (s) => [...s.rows].sort((a, b) => b.r - a.r);
/** 拼好的球，形状同 generate.js 的 make 给的，多一份 rows 说明各层是什么。quick 正拖着，数先不算，照 was 上一次的 */
export function compose(s, { quick = false, was = null } = {}) {
  const rows = ranked(s), all = rows.map(built), old = new Map(was?.layers.map((l) => [l.row, l]));
  const layers = all.map((b, i) => ({ ...b.layer, id: i + 1, rot: facing(rows[i], onOf(rows[i])), stamp: b.stamp }));
  const each = all.map((b, i) => { const n = quick && !b.count ? old.get(rows[i].key) ?? { rockets: 0, sails: 0, share: 0, busy: 0 } : counted(b); return { ...n, id: i + 1, row: rows[i].key, radius: rows[i].r, watts: watts(n.rockets, n.sails) }; });
  const sum = (k) => each.reduce((a, l) => a + l[k], 0), rockets = sum('rockets'), sails = sum('sails'), cloud = s.sail && cloudOf(s.sail);
  return {
    id: 'diy', bench: true, name: '我拼的球', layers: each, rockets, sails, watts: watts(rockets, sails), share: Math.max(0, ...each.map((l) => l.share)), busy: sum('busy'),
    level: layers.length ? Math.max(1, Math.ceil(latitudeOf(layers) / 15 - 1e-6)) : 0, star: layers.length || cloud ? holder([...rows.map((x) => x.r), ...(cloud?.rings ?? []).map((o) => o.radius)]).name : '母星系',
    shellStyles: Object.fromEntries(rows.flatMap((x, i) => (x.proto == null ? [] : [[i + 1, x.proto]]))),
    sphere: { kind: layers.length === 1 && !rows[0].back && upright(layers[0].rot) ? KIND.layer : KIND.layers, layers, ...(cloud && { swarm: cloud.sphere.swarm, swarmColors: cloud.sphere.swarmColors, sails: cloud.sphere.sails }) },
    extra: cloud ? { name: open(s.sail).name, sails: cloud.sails, cloud: cloud.cloud } : null,
    rows: rows.map((x, i) => ({
      key: x.key, id: i + 1, name: nameOf(x), r: x.r, lean: x.lean, to: x.to, back: x.back, proto: x.proto, full: solid(x),
      items: x.items?.map((it) => ({ key: it.key, el: it.el, name: ELEMENT.get(it.el).name, turn: it.turn, scale: it.scale, times: it.times, mirror: it.mirror, lat: it.lat, lon: it.lon, spots: seatsOf(it).map((p) => p.mid), half: seatsOf(it)[0]?.half ?? 0 })),
    })),
  };
}
/** 单看来源里的一层，小图用 */
export const alone = (row) => { const { layer, stamp } = built({ ...row, key: 0, r: 8000, back: false }); return { kind: KIND.layer, layers: [{ ...layer, id: 1, rot: onOf(row).rot ?? UP, stamp }] }; };
/** 写成蓝图。only 只抄第几层；'sail' 只抄戴森云（没有球层的也是它），和球分开贴，不会顺手盖掉玩家原来的轨道 */
export function write(s, only = null) {
  if (only === 'sail' || (!s.rows.length && s.sail)) return textOf(cloudOf(s.sail));
  const { sphere, shellStyles } = compose(s);
  return textOf({ sphere: exportSphere({ kind: sphere.kind, layers: sphere.layers }, shellStyles, only) }, { only });
}

// ---------- 颜色 ----------

/** 选中的是谁：{ row, item }，都没有就是整颗 */
const pick = (s, { row = null, item = null } = {}) => { const x = s.rows.find((r) => r.key === row) ?? null; return { row: x, item: x?.items?.find((i) => i.key === item) ?? null }; };
const dyes = ({ el, palette, paint }) => (paint.from || paint.colors.some(Boolean) ? recolor(soloOf(el, palette), paint.from, paint.colors) : soloOf(el, palette));
/** 选中的现在是哪几种颜色，底栏用。整颗的先看最占地方的那层，它没有的颜色看别的层；小件那层也一件件看 */
export function wells(s, sel) {
  let { row, item } = pick(s, sel);
  /** 几样合起来：前面的没有这种颜色，看后面的 */
  const merged = ([first, ...more]) => { const all = wells(s, first); for (const x of more) { if (all.shown.every(Boolean)) break; const o = wells(s, x); all.shown = all.shown.map((c, i) => c ?? o.shown[i]); all.moves = Math.max(all.moves, o.moves); } return all; };
  if (!row && s.rows.length) return merged(ranked(s).sort((a, b) => solid(b) - solid(a) || !!a.items - !!b.items).map((x) => ({ row: x.key })));
  if (row?.items && !item) return merged(row.items.map((it) => ({ row: row.key, item: it.key })));
  if (!row && s.sail) { const c = cloudOf(s.sail), { from, colors } = s.sail.paint ?? NONE; return { ...shades(c), from, colors, palette: c.palette }; }
  if (!row) return { shown: [null, null, null, null], moves: 1, from: null, colors: NONE.colors };
  if (!item) inOrder(row);
  const c = item ? dyes(item) : colored(row), { paint } = item ?? row;
  return { ...shades(c), from: paint.from, colors: paint.colors, palette: c.palette, art: !!c.hues && !paint.from };
}

// ---------- 动手 ----------

/** 各层隔开 1000 米以上：held 不动，挨着的往两边让，一样大的让到 held 外面。放不下的往里挤 */
export function spaced(rows, held = null) {
  const L = [...rows].sort((a, b) => a.r - b.r || (b.key === held) - (a.key === held)), at = Math.max(0, L.findIndex((x) => x.key === held)), n = L.length;
  const r = L.map((x) => Math.round(Math.max(LOW, Math.min(HIGH, x.r))));
  r[at] = Math.max(LOW + GAP * at, Math.min(HIGH - GAP * (n - 1 - at), r[at]));
  for (let i = at + 1; i < n; i++) r[i] = Math.min(HIGH - GAP * (n - 1 - i), Math.max(r[i], r[i - 1] + GAP));
  for (let i = at - 1; i >= 0; i--) r[i] = Math.max(LOW + GAP * i, Math.min(r[i], r[i + 1] - GAP));
  const to = new Map(L.map((x, i) => [x.key, r[i]]));
  return rows.map((x) => (x.r === to.get(x.key) ? x : { ...x, r: to.get(x.key) }));
}
const change = (s, key, f) => ({ ...s, rows: s.rows.map((x) => (x.key === key ? f(x) : x)) });
const swapItem = (s, row, it) => change(s, row.key, (x) => ({ ...x, items: x.items.map((i) => (i.key === it.key ? it : i)) }));
const FULL = '最多 10 层，先删一层';
const SAY = { size: '这个大小游戏里放不了', round: '一圈放不下这么多', near: '碰到别的小件了' };
/** 正对着的那一点落在这一层图纸的哪里。face 朝着镜头的方向，spun 这一层现在转过了几弧度 */
export const aim = (row, face, spun = 0) => inward(face, { rot: facing(row, onOf(row)), back: row.back, spun });
const paintBy = (paint, { from, color }) => (from !== undefined ? { ...NONE, from } : { ...paint, colors: paint.colors.map((c, i) => (i === color[0] ? color[1] : c)) });
/** 收藏里拿来的层，小件重新编号，不和手上的撞 */
const renew = (row, next) => (row.items ? { row: { ...row, items: row.items.map((i) => ({ ...i, key: next++ })) }, next } : { row, next });
const OPS = {
  /** 从一颗球改起：整个换掉 */
  whole: (s, { from }) => { let { next } = s; const rows = spaced(from.rows.map((x) => { const got = renew(x, next + 1), key = next; next = got.next; return { ...got.row, key }; })); return { s: { rows, sail: from.sail ?? null, next }, sel: {} }; },
  /** 加一层。盖满的贴着原来盖满的外面放，不挡更外面镂空的和小件；镂空的放最外面 */
  add(s, { row }) {
    if (s.rows.length >= MOST) return { s, say: FULL };
    const key = s.next, r = s.rows.map((x) => x.r), base = Math.max(...s.rows.filter(solid).map((x) => x.r));
    const at = !r.length ? row.r : !solid(row) ? Math.max(...r) + STEP : base > 0 ? Math.min(base + STEP, ...r.filter((x) => x > base)) : Math.min(...r) - STEP;
    const got = renew(row, key + 1);
    return { s: { ...s, next: got.next, rows: spaced([...s.rows, { ...got.row, key, r: at }], key) }, sel: { row: key } };
  },
  /** 换掉一层：大小、朝向照原来的 */
  swap: (s, { row, at }) => { const got = renew(row, s.next); return { s: { ...change(s, at, ({ key, r, lean, to, back }) => ({ ...got.row, key, r, lean, to, back })), next: got.next }, sel: { row: at } }; },
  sail: (s, { from }) => ({ s: { ...s, sail: from } }),
  /** 放一件小件：先放手上这层、别的小件层，都没地方就在最外面另开一层 */
  put(s, { el, palette, face, spun = {}, at = null, like = null }) {
    const it = { key: s.next, el, palette, turn: 0, scale: ELEMENT.get(el).scale, mirror: false, times: 1, paint: NONE, ...like }, lists = s.rows.filter((x) => x.items).sort((a, b) => (b.key === at) - (a.key === at) || b.r - a.r);
    const spot = (row) => { const p = aim(row, face, spun[row.key]); return { ...it, key: s.next, times: 1, lat: Math.max(-60, Math.min(60, latOf(p))), lon: lonOf(p) }; };
    for (const row of lists) { const want = spot(row), got = drop(partIn(it), want, besides(row)); if (got) return { s: { ...change(s, row.key, (x) => ({ ...x, items: [...x.items, { ...want, ...got }] })), next: s.next + 1 }, sel: { row: row.key, item: it.key } }; }
    if (s.rows.length >= MOST) return { s, say: lists.length ? '放满了，先删一件' : FULL };
    const row = { key: s.next + 1, r: s.rows.length ? Math.max(...s.rows.map((x) => x.r)) + STEP : 8000, lean: 0, to: 0, back: false, proto: null, paint: NONE, items: [] }, want = spot({ ...row, items: [it] });
    return { s: { ...s, next: s.next + 2, rows: spaced([...s.rows, { ...row, items: [want] }], row.key) }, sel: { row: row.key, item: want.key }, ...(lists.length && { say: '这层放满了，在外面另开了一层' }) };
  },
  again(s, { row, item, ...o }) { const { item: it } = pick(s, { row, item }); return OPS.put(s, { ...o, el: it.el, palette: it.palette, at: row, like: { turn: it.turn, scale: it.scale, mirror: it.mirror, paint: it.paint } }); },
  /** 改一层：半径、倾斜、朝哪边、反着转、壳纹 */
  row: (s, { row, set }) => { const t = change(s, row, (x) => ({ ...x, ...set })); return { s: set.r == null ? t : { ...t, rows: spaced(t.rows, row) } }; },
  flip: (s, { row }) => ({ s: change(s, row, (x) => ({ ...x, back: !x.back })) }),
  /** 改一件小件；碰着了、放不下就留在原处，说一声 */
  item(s, { row, item, set }) {
    const { row: x, item: was } = pick(s, { row, item });
    if (!was) return { s };
    const it = { ...was, ...set }, got = fits(x, it, was);
    return got.miss ? { s, say: SAY[got.miss] } : { s: swapItem(s, x, it) };
  },
  mirror: (s, o) => OPS.item(s, { ...o, set: { mirror: !pick(s, o).item?.mirror } }),
  /** 删掉选中的小件或一层；小件删光了，那一层也不留 */
  drop(s, { row, item = null }) {
    const { row: x } = pick(s, { row });
    if (!x) return { s };
    const items = item == null ? [] : x.items.filter((i) => i.key !== item);
    return items.length ? { s: change(s, row, () => ({ ...x, items })), sel: { row } } : { s: { ...s, rows: s.rows.filter((i) => i !== x) }, sel: {} };
  },
  clear: (s) => ({ s: { ...s, rows: [], sail: null }, sel: {} }),
  /** 换颜色：from 换一整套（null 回到自己的），color: [第几种, 颜色]。没选中就整颗都换，戴森云也跟着换 */
  paint(s, { row = null, item = null, ...o }) {
    if (!s.rows.length && !s.sail) return { s };
    const dip = (x) => ({ ...x, paint: paintBy(x.paint, o) });
    const items = (list) => list.map((it) => { if (item != null && it.key !== item) return it; const next = dip(it); seats.set(next, seatsOf(it).map((a) => ({ ...a, part: partIn(next) }))); return next; });
    return { s: { ...s, ...(row == null && s.sail && { sail: dip({ paint: NONE, ...s.sail }) }), rows: s.rows.map((x) => (row != null && x.key !== row ? x : x.items ? { ...x, items: items(x.items) } : dip(x))) } };
  },
  /** 壳纹：没选中就各层都换 */
  shell: (s, { row = null, proto }) => ({ s: { ...s, rows: s.rows.map((x) => (row != null && x.key !== row ? x : { ...x, proto })) } }),
};
/** 做一下：回 { s 新的一份, sel 接下来选中谁（没写就不变）, say 要说的话 } */
export const edit = (s, { do: what, ...o }) => OPS[what](s, o);

/** 从本机读回来的：图案改过、对不上的层和小件丢掉，别的照旧 */
export function revive(s) {
  if (!Array.isArray(s?.rows)) return null;
  const ok = (f) => { try { return !!f(); } catch { return false; } }, rows = [];
  for (const x of s.rows) {
    if (!x.items) { if (ok(() => onOf(x))) rows.push(x); continue; }
    const row = { ...x, items: [] };
    for (const it of x.items) if (ELEMENT.has(it.el) && ok(() => fits(row, it).at)) row.items.push(it);
    if (row.items.length) rows.push(row);
  }
  return { rows: spaced(rows), sail: s.sail && ok(() => open(s.sail)) ? s.sail : null, next: Math.max(s.next ?? 1, 1 + Math.max(0, ...rows.flatMap((x) => [x.key, ...(x.items ?? []).map((i) => i.key)]))) };
}
