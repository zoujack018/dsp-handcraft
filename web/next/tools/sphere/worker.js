// 后台线程：多层、单层全球、定制的一颗一颗地随机出，窄带、太阳帆一样花样出一条；换颜色、拖滑杆只改手上这批。来了新的一批，旧的就停
import { DESIGNS } from '../../../../src/sphere/designs.js';
import { PALETTES } from '../../../../src/sphere/colors.js';
import { follow, hoop, recolor, redraw, ring, shades, slots, suggest, textOf } from '../../../../src/sphere/generate.js';
import { resize, smallest } from '../../../../src/sphere/resize.js';
import { layerOption, optionSphere, replaceLayers } from '../../../../src/sphere/replace.js';
import { bandArt, imageArt, textArt } from '../../../../src/sphere/art.js';
import { cloud, order, SWARMS } from '../../../../src/sphere/swarm.js';
import { WORDY } from '../../../../src/sphere/ribbon.js';
import { rolled, span, STRIPS, TIMES, WIDE } from '../../../../src/sphere/strips.js';
import { layerFromBookmark, restore } from './restore.js';
import { exportSphere } from './shell-choice.js';
import { createDeck } from './deck.js';
import { shuffle } from './pick.js';
import { benchJobs } from './bench-worker.js';
import { scoresOf, weightOf } from './score.js';

/** 照最高的应力系统出；太阳帆吸附按 3 级算吸满要多久 */
const LEVEL = 6, ABSORB = 3;
/** paint 玩家选的颜色：{ from 哪一套现成的（null 是一颗一套）, colors 自己挑的四种，没挑的是 null, own 一颗一套时照这个次序发，null 是出来时的那套 }；form 滑杆：窄带的宽窄、半径、格数，太阳帆的张数、半径，写在窄带上的字的宽窄、半径，整球最外一层的半径 size、转速差 gap（没拖过的不写，一样都没有是 null）；shots 玩家放的图裁成什么样 */
let now = 0, dabs = 0, paint = null, form = null, shots = null;
/** 手上这批：{ base 作品自己的颜色, name, nth 第几颗, make 照最新的滑杆重做一颗（窄带、太阳帆），whole 是整球：拖半径等比放大缩小，least 最小能到多少, ball 上了玩家的颜色, paint、form、shots 照哪次的颜色、滑杆、裁图做的，way 裁图给几个框（不是图的没有） } */
const kept = new Map(), breathe = () => new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok(); }; c.port2.postMessage(0); });
const send = (type, data) => postMessage({ type, ...data });
/** 出错的跳过，留一句在日志里 */
const attempt = (name, f) => { try { return f(); } catch (e) { console.warn(name, e); return null; } };
/** 上玩家的颜色；上不了的留着自己的颜色。「换一组配色」是轮着发的，名画、文物不跟着换，还是原作的颜色；玩家点了哪一套、自己挑了颜色才换 */
const suit = (base, nth, applied = paint) => applied.from ?? (base.hues ? null : applied.own?.[nth % applied.own.length]) ?? null;
const coat = (name, base, nth) => { const from = suit(base, nth); return from || paint.colors.some(Boolean) ? attempt(name, () => recolor(base, from, paint.colors)) ?? base : base; };
/** 只在送给页面、写出蓝图时套上选过的壳纹。保留图案本来的每块壳，换层后也能恢复该图案的原样。 */
function styledSphere(sphere, styles) {
  if (!Object.keys(styles).length) return sphere;
  const layers = sphere.layers.map((l) => {
    const proto = styles[l.id];
    return proto == null ? l : { ...l, shells: l.shells.map((s) => ({ ...s, proto })) };
  });
  return { ...sphere, layers };
}
/** 送给页面的：去掉送不过去的函数。palette 是用了哪一套，自己挑过颜色的是 null；suit 不管挑没挑，底下是哪一套；art 底下是原作的颜色（送那几种颜色），told 颜色是玩家点名要的 */
const slim = ({ on, from, tint, seen, sphere, hues, ...c }, { name, way, nth, least, layerKey, shellStyles = {}, custom = false }, applied = paint) => {
  const asked = suit({ hues }, nth, applied), palette = asked ?? c.palette, p = asked ? PALETTES[asked] : hues ?? PALETTES[palette], mine = applied.colors.some(Boolean) || (custom && !applied.from);
  const order = seen?.get(p)?.order ?? from?.order?.get(p);
  return { ...c, name, way, ...(layerKey && { layerKey }), sphere: styledSphere(sphere, shellStyles), shellStyles, belt: name.endsWith('腰带'), suit: palette, palette: mine ? null : palette, ...(hues && !asked && { art: { line: hues.line, tones: hues.tones } }), slots: order, ...(least && { least }) };
};
/** 整球照最新的滑杆放大缩小、拉开层距，没拖过的是出来时那样 */
const sized = (base) => resize(base, form?.size, ABSORB, form?.gap);
function keep(id, key, made, more) { const it = more.whole ? { ...more, least: smallest(made) } : more, base = it.whole ? sized(made) : made, ball = coat(it.name, base, it.nth); kept.set(key, { ...it, base, ball, paint, form, shots }); send('ball', { id, key, ball: slim(ball, it) }); }

/** 发牌（deck.js）。gone 是下架的，写成 likes.js 的 keyOf 那样；一类全下架了等于没下架 */
const deck = createDeck(DESIGNS);
let gone = new Set();
const listed = (group, ids) => { const on = ids.filter((id) => !gone.has(`${group}:${id}`)); return on.length ? on : ids; };
/** 大家的收藏、出现次数和下架名单（likes.js 的 load）：受欢迎的多出，下架的不再随机出。收藏过的、已经在手上的不动 */
function rank({ counts, shown, off }) {
  gone = new Set(off);
  const key = (d) => 'ball:' + d.id, scores = scoresOf({ counts, shown }, DESIGNS.map(key)), on = new Set(listed('ball', DESIGNS.map((d) => d.id)));
  deck.rank({ weight: (d) => weightOf(scores.get(key(d)).score), off: (d) => !on.has(d.id) });
}
/** want: { kind, seed 第几批, count, names 这批用哪些配色, ids 要重出的那批有哪几种（刷新回来还是刚才那批，用完了再发牌） }。推荐是多层的、单层全球的轮着出，头一颗（默认放大的那颗）也一批多层、一批单层（用户 2026/12/31） */
async function full(id, want) {
  const seed = want.seed * 101 + 1, make = (d, kind, k) => attempt(d.name, () => suggest({ id: d.id, seed, kind, palette: want.names[k % want.names.length], level: LEVEL, absorb: ABSORB }));
  const used = new Set(), again = (want.ids ?? []).map((k) => DESIGNS.find((d) => d.id === k)).filter(Boolean);
  let got = 0;
  for (let tries = 0; got < want.count && tries < DESIGNS.length * 2; tries++) {
    let kind = want.kind === 'mix' ? ((got + want.seed) % 2 ? 'one' : 'many') : want.kind;
    const draw = () => deck.draw(kind, want.seed * 31 + 7, used);
    let d = again.shift() ?? draw();
    if (!d && want.kind === 'mix') { kind = kind === 'one' ? 'many' : 'one'; d = draw(); } // 轮着出：一类下架得没有了，拿另一类补满
    if (!d) break;
    used.add(d);
    await breathe();
    if (now !== id) return;
    const c = make(d, kind, got);
    if (c?.miss === 'kind') { deck.hold(d, kind); used.delete(d); } else if (c && !c.miss) keep(id, `${id}:${got}`, c, { name: d.name, whole: true, nth: got++ });
  }
  deck.done(used);
  send('done', { id, got });
}
/** 定制：玩家打的字 text（画成的图）、放的图 shots（裁好的），换着花样和颜色各出几颗。写在窄带上的字排在整球的前面（用户 2026/12/31）；又有字又有图的，每样至少出一颗。还在出的时候玩家就动手裁了，没出的照最新裁的来 */
async function own(id, want) {
  const words = want.text ? [...bandArt(want.text).map((a) => ({ ...a, once: true })), ...textArt(want.text)] : [], list = () => { const pics = shots ? imageArt(shots) : []; return want.lead === 'pic' ? [...pics, ...words] : [...words, ...pics]; };
  let got = 0, cut = shots, all = list();
  for (let k = 0; got < Math.max(want.count, all.length) && all.length && k < want.count * 2; k++) {
    if (all[k % all.length].once && k >= all.length) continue;
    await breathe();
    if (now !== id) return;
    if (cut !== shots) { cut = shots; all = list(); }
    const a = all[k % all.length], seed = want.seed * 101 + Math.floor(k / all.length), palette = want.names[got % want.names.length];
    const make = a.make && (() => attempt(a.name, () => hoop({ id: a.name, draw: (r, half) => a.make(r, half, want.seed), seed, half: form.half, radius: form.radius, palette, absorb: ABSORB }))), c = make ? make() : attempt(a.name, () => suggest({ id: a.name, seed, draw: a.draw, palette, level: LEVEL, absorb: ABSORB }));
    if (c && !c.miss) keep(id, `${id}:${got}`, c, { name: a.name, way: a.way, make, whole: !make, nth: got++ });
  }
  send('done', { id, got });
}
/** 这一样图案一圈几格：玩家拖过的照他的，没拖过的照批号掷 */
const times = (k, { half, times, seed }) => times[k] ?? rolled(k, half, seed);
/** 有滑杆的两类，照最新的滑杆做一条：窄带、太阳帆 */
const shape = (k, palette) => (form.sails ? attempt(SWARMS[k].name, () => cloud({ id: k, seed: form.seed, sails: form.sails, radius: form.radius, palette })) : attempt(STRIPS[k].name, () => ring({ id: k, n: times(k, form), half: form.half, radius: form.radius, palette, absorb: ABSORB })));
/** 拖滑杆的时候可能还没出完：没出的照最新的 form */
async function shaped(id, want) {
  const all = form.sails ? SWARMS : STRIPS;
  let got = 0;
  for (const [i, k] of shuffle(listed(form.sails ? 'sail' : 'band', Object.keys(all)), want.seed * 31 + 7).entries()) {
    await breathe();
    if (now !== id) return;
    const make = () => shape(k, want.names[i % want.names.length]), c = make();
    if (c) { keep(id, `${id}:${k}`, c, { name: all[k].name, make, nth: i }); got++; }
  }
  send('done', { id, got });
}
/** 拖了滑杆重做一颗，颜色 1、2、3 还是原来那几块 */
const remake = ({ make, base }) => { const c = make(); return c && base.seen ? follow(c, base) : c; };
/** 这一颗照最新的颜色、滑杆、裁图改好；已经是最新的不动 */
function renew(key) {
  const was = kept.get(key), recut = was?.way && was.shots !== shots, slid = (was?.make || was?.whole) && was.form !== form;
  if (!was || (was.paint === paint && !slid && !recut)) return;
  const art = recut && imageArt(shots).find((a) => a.name === was.name);
  let base = art ? attempt(was.name, () => redraw(was.base, art.draw)) ?? was.base : slid && was.make ? remake(was) ?? was.base : was.base;
  if (slid && was.whole) base = sized(base);
  const mixed = base === was.base ? was.mixed : was.picks && replaceLayers(base, was.picks, ABSORB, was.ball);
  const ball = coat(was.name, mixed ?? base, was.nth);
  kept.set(key, { ...was, base, mixed, ball, paint, form, shots }); send('swap', { key, ball: slim(ball, was), art: !!art });
}
/** 手上这批一颗一颗地改，正看着的那颗先改；又来新的改法就停，由新的那次接着改完 */
async function redo(first) {
  const turn = ++dabs, id = now;
  for (const key of [first, ...[...kept.keys()].filter((k) => k !== first)]) {
    renew(key);
    if (key === first) send('dabbed', {});
    await breathe();
    if (turn !== dabs || now !== id) return;
  }
}
// 换层单独抽一批，和主图案的牌堆、发牌进度互不影响。换批时停止准备旧图。
let options = null;
// 收藏只借用单层图案的形状。旧版只记了编号，照整球 DIY 的规则找回种子。
function savedDesigns(saved) {
  const list = [];
  for (const item of saved) {
    if (item?.key?.startsWith('layer:') && item.record) {
      list.push({ id: item.key, seed: item.record.seed, layer: item.record });
      continue;
    }
    const id = /^ball:([a-z0-9_-]{1,20})$/.exec(item?.key)?.[1], r = item?.record;
    if (!id || (r?.id != null && r.id !== id)) continue;
    const seed = r == null ? null : r.seed ?? (r.batch ?? 1) * 101 + 1;
    if (seed == null || (Number.isSafeInteger(seed) && seed >= 0)) list.push({ id, seed });
  }
  return list;
}
function savedOption({ id, seed, layer }) {
  if (layer) return layerFromBookmark(id, layer);
  const design = DESIGNS.find((d) => d.id === id);
  if (!design) return null;
  const actual = seed ?? restore({ key: 'ball:' + id })?.base.seed;
  return actual == null ? null : layerOption(design, actual);
}
async function prepareOptions({ key, seed, saved }) {
  // 调色时保留已经能选的图案，只重画小图。收藏增删或切回浏览后不能沿用上回的表。
  const sources = Array.isArray(saved) ? savedDesigns(saved) : null;
  const source = sources && JSON.stringify(sources.map(({ id, seed }) => [id, seed]));
  const reuse = options?.key === key && options.seed === seed && options.source === source && options.done;
  const picks = reuse ? options.picks : new Map();
  const list = options = { key, seed, source, picks, done: reuse };
  const host = kept.get(key)?.base;
  if (host?.layers.length && !host.rings) {
    for (const design of reuse ? picks.values() : sources ?? shuffle(DESIGNS, seed * 31 + 7).filter((d) => !gone.has('ball:' + d.id))) {
      await breathe();
      if (options !== list) return;
      const { ball, nth, custom, paint: applied } = kept.get(key);
      if (!reuse && picks.has(design.id)) continue;
      const pick = reuse ? design : attempt(design.id, () => sources ? savedOption(design) : layerOption(design, seed));
      if (!pick) continue;
      const { name, choice, draw } = pick;
      const sphere = attempt(name, () => optionSphere(draw, ball));
      if (!sphere) continue;
      if (!reuse) picks.set(choice, pick);
      // 外层的 seed 供页面判断是哪批请求，小图的 seed 随收藏、换层一起保留。
      const preview = slim({ sphere, id: choice, seed: pick.seed, palette: ball.palette, ...(ball.told && { told: true }), seen: ball.seen, from: ball.from }, { name, nth, custom, layerKey: pick.source && choice }, applied);
      send('option', { key, seed, choice, ball: preview });
      if (!sources && !reuse && picks.size === 12) break;
    }
  }
  list.done = true;
  send('optionsDone', { key, seed });
}
function replace({ key, layer, choice, seed }) {
  const fail = () => send('replaceFailed', { key });
  const pick = options?.key === key && options.seed === seed && options.picks.get(choice);
  if (choice !== null && !pick) return fail();
  renew(key);
  const it = kept.get(key);
  if (!it || it.base.rings || !it.base.layers.some((x) => x.id === layer)) return fail();
  const picks = new Map(it.picks);
  if (choice === null) picks.delete(layer); else picks.set(layer, pick);
  const mixed = attempt(it.name, () => replaceLayers(it.base, picks, ABSORB, it.ball));
  if (!mixed) return fail();
  const ball = coat(it.name, mixed, it.nth);
  kept.set(key, { ...it, picks, mixed, ball });
  send('swap', { key, ball: slim(ball, it), replaced: layer });
}
function shell({ key, layer, proto }) {
  if (proto !== null && (!Number.isInteger(proto) || proto < 0 || proto > 6)) return;
  renew(key);
  const it = kept.get(key), layers = it?.ball.sphere.layers;
  if (!layers?.length || (layer !== null && !layers.some((l) => l.id === layer))) return;
  const shellStyles = { ...it.shellStyles };
  for (const { id } of layers) {
    if (layer !== null && id !== layer) continue;
    if (proto === null) delete shellStyles[id]; else shellStyles[id] = proto;
  }
  it.shellStyles = shellStyles;
  send('swap', { key, ball: slim(it.ball, it), styled: true });
}
// DIY 用独立的线程，浏览那边照常出图
const jobs = {
  ...benchJobs({ send, slim, breathe, attempt, listed }),
  rank,
  options: prepareOptions,
  replace,
  shell,
  batch({ id, want }) { options = null; now = id; kept.clear(); paint = want.paint; form = want.form; shots = want.shots ?? null; return want.kind === 'own' ? own(id, want) : want.kind === 'band' || want.kind === 'sail' ? shaped(id, want) : full(id, want); },
  paint: ({ first, paint: p }) => { paint = p; return redo(first); },
  shape: ({ first, form: f }) => { form = f; return redo(first); },
  crop: ({ first, shots: s }) => { shots = s; return redo(first); },
  /** 这颗球现在的四种颜色，能不能全换。问到、抄到哪一颗，哪一颗先改成最新的 */
  wells({ key }) { renew(key); const c = kept.get(key); if (c) send('wells', { key, ...shades(c.ball) }); },
  /** meta 是页面点复制那一刻的配置，添上抄走的这颗照哪次的滑杆做的（form）带回去；copy 是抄走的这颗的数，slots 是颜色 1、2、3 各上了哪个色号：记一条用，见 report.js */
  text({ key, only, meta, randomShell = false }) {
    renew(key);
    const it = kept.get(key), c = it?.ball;
    if (!c) return;
    const { sphere, ...copy } = slim(c, it), own = meta?.colors.some(Boolean);
    send('text', { key, only, meta: { ...meta, form: it.form }, copy: { ...copy, slots: own ? attempt(it.name, () => (c.rings ? order(c.rings) : slots(c, copy.art ? c.hues : PALETTES[copy.suit]).order)) : null }, text: textOf({ sphere: randomShell ? exportSphere(sphere, it.shellStyles, only) : sphere }, { only }) });
  },
};
// 里面出了没料到的错，也让页面知道，不要一直转
addEventListener('unhandledrejection', (e) => { throw e.reason; });
self.onmessage = ({ data }) => jobs[data.type](data);
send('ready', { times: TIMES, wide: WIDE, wordy: WORDY, spans: Object.fromEntries(Object.keys(STRIPS).map((k) => [k, span(k)])), palettes: Object.fromEntries(Object.entries(PALETTES).map(([k, p]) => [k, { name: p.name, line: p.line, tones: p.tones, plain: p.plain }])) });
