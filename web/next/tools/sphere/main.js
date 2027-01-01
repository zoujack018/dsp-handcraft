// 球体蓝图生成器：一打开就随机出一批，换一类、换一批连形状带颜色全换新的；点左边的小图换主图，底栏换颜色，右栏复制、调光度、改球层
import { inner } from '../../ui/html.js';
import { morph } from './morph.js';
import { createGlobe, YAW } from './globe.js';
import { sample } from './motifs.js';
import { layerBookmark, layerTarget } from './layer-bookmark.js';
import { createFavorites } from './favorites.js';
import { createLikes, keyOf } from './likes.js';
import { createQuota } from './quota.js';
import { artBlock, bandBlock, colorBlock, COPIES, cropBlock, kindBlock, controls, editor, library, ordered, titleBlock, room, rulerOf, SAILS, sailBlock, sideBlock, sizeBlock, statsBlock, strip, topBlock, wordBlock } from './parts.js';
import { lens } from './aim.js';
import { createDesk } from './diy.js';
import { shuffle } from './pick.js';
import { loadOrigins, originOf } from './origins.js';
import { wireTopbar } from '../../ui/topbar.js';
import { wheelArea, wheelFactor } from '../../ui/wheel.js';
import { WORKER } from 'nx:sphere';
import { face, sampleText } from './words.js';
import { begin, copied, noteOf, saw } from './report.js';
import { version } from '../../../../package.json';
import { cutOut, drag, fix, halfIn, load, sketch, slideOf, START, startOf, turned, zoomOf } from './crop.js';

const $ = (q) => document.querySelector(q), slot = (k) => $(`[data-slot="${k}"]`), COUNT = 12, SPIN = 1.5, OWN = { from: null, colors: [null, null, null, null], own: null };
const state = { kind: 'mix', lum: '1', half: 15, radius: 8000, size: null, gap: 0, sails: 1e5, orbit: 13000, times: {}, names: [], paint: OWN, text: '', pics: [null, null], cuts: [START, START, START], seam: 12, crop: false, lead: 'text', badFile: '', batch: 1 + Math.floor(Math.random() * 1e5), spin: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : SPIN, only: null };
const stacked = matchMedia('(width < 1152px)');
let edit = null, series = 0;
let chars = 0; // 手上这一批写了几个字
let info = null, balls = [], on = null, id = 0, busy = false, wake = 0, wells = null;

// 后台线程的地址由打包脚本给：网站上是 a/sphere-worker-<哈希>.js，试用页（tools/sphere-lab.mjs）是内联的那份
const worker = new Worker(WORKER), favorites = createFavorites(), quota = createQuota(undefined, toast);
// DIY 是另一张台子（diy.js），自己有后台线程。在那边的时候，浏览这边手上的都留着，后台送来的先攒在 browsing.pending
let browsing = null;
const diy = () => !!browsing;
const main = canvas3d(() => createGlobe($('.sp-globe')));
// 小图在看不见的画布上画。有的浏览器（Safari 16）离屏画布画不了 3D，换成没放进页面的普通画布
const small = canvas3d(() => { try { return createGlobe(new OffscreenCanvas(232, 232)); } catch { return createGlobe(document.createElement('canvas')); } });
small.size(232, 232, 1);
/** 显卡加速关着、浏览器太旧，画不了 3D：说明白，报上去，这一页就到这儿 */
function canvas3d(make) {
  try { return make(); } catch (e) {
    say('这个浏览器画不出球\n打开硬件加速，或者换个新版浏览器');
    begin(version); wireTopbar(undefined, { tool: 'sphere' });
    throw e;
  }
}

/** 光度：没填、填错了照 1 算；逗号当小数点 */
const lum = () => { const n = Number(state.lum.normalize('NFKC').replace(/[\s×x]/gi, '').replace(',', '.')); return n > 0 && n < 1e4 ? n : 1; };
/** 发电乘上光度 */
const lit = (b) => ({ ...b, watts: b.watts * lum(), cloud: (b.cloud ?? 0) * lum(), ...(b.extra && { extra: { ...b.extra, cloud: b.extra.cloud * lum() } }), layers: b.layers.map((l) => ({ ...l, watts: l.watts * lum() })) });
const itemFor = (key) => balls.find((x) => x.key === key);
const current = () => itemFor(on)?.ball ?? null;
const bookmarkKey = (b) => b.layerKey ?? keyOf(b);
const put = (k, h) => { morph(slot(k), inner(h)); if (k === 'library' || k === 'editor') quota.show(); };
function say(t) { const p = $('.sp-msg'); p.hidden = !t; p.textContent = t; }
let toastTimer = 0;
/** 页面下方弹一句，过几秒自己走（同计算器的提示条） */
function toast(text) {
  const t = $('.sp-toast');
  t.textContent = text; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 4000);
}
/** 光度、滑杆和底栏的几块，不给就全画 */
function drawBar(...parts) {
  const b = current(), { from, colors } = state.paint, seen = wells?.key === on ? wells : null, p = info.palettes[from] ?? b?.art ?? info.palettes[b?.suit ?? b?.palette] ?? info.palettes.gold;
  const shown = [...p.tones, p.line].map((c, i) => colors[i] ?? seen?.shown[i] ?? c);
  const blocks = {
    title: () => titleBlock(b, b && ordered(b)[state.only], b?.art && b.palette ? '原作颜色' : info.palettes[b?.palette]?.name ?? '自己配的', shown),
    library: () => library(),
    top: () => topBlock(state, b?.star),
    // 定制里写在窄带上的字拖宽窄和半径，盖满整球的只拖半径。换批的空当里照刚才那颗摆着，免得一闪
    band: () => { const shown = b ?? (busy ? was : null); return { mix: () => '', band: () => bandBlock(state, info, b), sail: () => sailBlock(state) }[state.kind]?.() ?? (wordy() && !(shown && !shown.band) ? wordBlock(state, info) : sizeBlock(state, shown)); },
    // 自己挑过的照挑的显示；没挑过的照这颗球现在的颜色
    color: () => colorBlock(info, { names: state.names, shown, used: colors.map((_, i) => !seen || !!seen.shown[i]), from, own: colors.some(Boolean), moves: seen?.moves ?? 1 }),
    art: () => (state.kind === 'own' ? artBlock({ ...state, crop: state.crop && !!cropped() }) : ''),
  };
  if (parts.includes('color')) parts.push('library', 'title');
  for (const k of parts.length ? parts : Object.keys(blocks)) {
    // 换批时保留正在预览的球名与配色，等下一颗出现再一起换。
    if (k === 'title' && !b && busy) continue;
    put(k, blocks[k]());
  }
}
function drawRight() {
  if (diy()) return desk.right();
  const b = current() && lit(current());
  put('stats', statsBlock(b, !!b?.rings || state.kind === 'sail', state.only != null));
  const selected = b && ordered(b)[state.only];
  put('side', sideBlock(b, b?.star ?? '母星系', state.only, edit?.layer, $('.sp-howto')?.open, !!selected && layerSaved(b, selected.id), originOf(b)));
  if (b) {
    $('.nx-right .nx-hot-s').textContent = b.layers.length > 1 ? `全部 ${b.layers.length} 层` : COPIES[b.sphere.kind];
    drawLayers(current()); drawMotifs();
  }
  drawBar('title', 'top');
  $('.nx-right').classList.remove('stale'); $('[data-act="copy"]').disabled = !b;
}
/** 有腰带的从斜前方看，腰带在侧面，正对着看不到。图拼的球框架画淡一点，不挡着画 */
const leanTo = (b) => (b?.belt ? 0.85 : 0), faintOf = (b) => (b?.way ? 0.65 : 0);
/** 换主图：从正面开始转，和小图一个样。玩家自己转的角度留着，裁背面时转过去的转回来 */
function place(sphere) { state.only = null; time = 0; if (yaw === YAW + Math.PI) yaw = YAW; main.set(sphere ?? null); dirty = true; }
/** 小件只画球上那一块，凑近了看 */
const closeTo = (half) => (half ? Math.max(1, Math.min(4, 0.8 / Math.sin(Math.min(90, half) * (Math.PI / 180)))) : 1);
function thumb(canvas, ball) { small.set(ball.sphere); small.frame({ yaw: YAW + leanTo(ball), margin: 0.92, zoom: closeTo(ball.near), faint: faintOf(ball), styles: ball.shellStyles }); const g = canvas.getContext('2d'); g.clearRect(0, 0, canvas.width, canvas.height); g.drawImage(small.canvas, 0, 0); }
/** 每张小图上画着的是哪一颗：画过的不再画 */
let drawn = new WeakMap();
// 原图可以各层用不同的纹样。跟随主图的「单看」，在整球和指定层之间切换。
function drawMotifs() {
  for (const canvas of slot('side').querySelectorAll('canvas[data-motif]')) {
    const ink = getComputedStyle(canvas).color;
    if (drawn.get(canvas) === ink) continue;
    sample(canvas, +canvas.dataset.motif, ink);
    drawn.set(canvas, ink);
  }
}
function setShell(proto) {
  const b = current();
  if (!b || b.rings) return;
  const layer = ordered(b)[state.only]?.id ?? null;
  worker.postMessage({ type: 'shell', key: on, layer, proto });
}
function drawLayers(b) {
  let set = false;
  slot('side').querySelectorAll('[data-mini]').forEach((canvas) => {
    if (drawn.get(canvas) === b) return;
    if (!set) { small.set(b.sphere); set = true; }
    small.frame({ yaw: YAW, only: +canvas.dataset.mini, margin: 0.94, styles: b.shellStyles });
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(small.canvas, 0, 0, canvas.width, canvas.height);
    drawn.set(canvas, b);
  });
}
/** DIY 右栏每层的小图：一层一层单独画，没动过的不重画 */
function drawMinis(b) {
  for (const canvas of slot('side').querySelectorAll('[data-mini]')) {
    const l = b?.sphere.layers.find((x) => String(x.stamp) === canvas.dataset.stamp), key = l && `${l.stamp}|${l.rot}`;
    if (!l || drawn.get(canvas) === key) continue;
    small.set({ kind: 1, layers: [l] });
    small.frame({ yaw: YAW, margin: 0.94, styles: { [l.id]: b.shellStyles[l.id] } });
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(small.canvas, 0, 0, canvas.width, canvas.height);
    drawn.set(canvas, key);
  }
  drawMotifs();
}
function thumbs(root, items) {
  root.querySelectorAll('canvas').forEach((c, i) => {
    const { ball } = items[i];
    if (drawn.get(c) !== ball) { thumb(c, ball); drawn.set(c, ball); }
  });
}
const likes = createLikes(() => {
  if (diy()) return desk.shelf();
  if (edit) drawEditor(); else drawStrip();
  if (state.only != null) drawRight();
});
/** 分数和下架名单：一打开就去取，第一批最多等到打开后 1.2 秒。来晚了接着用在后面的几颗上，取不到就全部照常出 */
const board = likes.load(), rank = (to) => board.then((b) => b && to.postMessage({ type: 'rank', ...b })), soonest = Promise.race([rank(worker), new Promise((ok) => setTimeout(ok, 1200))]);
const savedLayers = new Set();
favorites.layerKeys().then((keys) => {
  for (const key of keys) savedLayers.add(key);
  if (info && state.only != null) drawRight();
});
function bookmarkState(b) {
  if (b.layerKey) {
    const liked = savedLayers.has(b.layerKey);
    return { liked, count: Number(liked) };
  }
  return likes.read(b);
}
function layerSaved(b, layer) { return bookmarkState(layerTarget(b, layer)).liked; }
function drawStrip() {
  // 换层时只画左栏看得见的单层图案，整球缩图等切回图鉴再补。
  if (edit) return;
  put('strip', strip(balls, on, busy, bookmarkState));
  thumbs(slot('strip'), balls);
}
function drawControls() {
  put('controls', controls(balls.findIndex((b) => b.key === on), busy ? COUNT : balls.length, state.spin, edit, state.only));
}
function show(key) {
  on = key; say(''); place(current()?.sphere); drawRight(); drawBar('band', 'color', 'art'); drawCrop();
  worker.postMessage({ type: 'wells', key }); drawControls(); drawStrip();
}

function drawEditor() {
  $('.sp-catalog').hidden = !!edit;
  slot('editor').hidden = !edit;
  if (!edit) { slot('editor').replaceChildren(); return; }
  put('editor', editor(edit, current()?.changes?.[edit.layer], bookmarkState));
  thumbs(slot('editor'), edit.options);
}
function optionTab(saved) {
  if (edit.saved === saved) return;
  edit.saved = saved;
  // 收藏夹请求用独立的批号，切回来仍是先前浏览的那一批。
  options(saved ? -(++series) : edit.browseSeed);
}
/** 换层时翻到哪一批单层图案：关了再开、刷新以后还是它，点「换一批」才换 */
const shelves = new Map();
async function options(seed = state.batch + ++series) {
  if (!edit) return;
  // 一批单层图案换色，各自更新原来的格子。避免每次调色都跳回第一张。
  if (!edit.saved) edit.browseSeed = seed;
  const same = edit.seed === seed;
  if (seed >= 0) shelves.set(state.batch, seed);
  Object.assign(edit, { seed, options: same ? edit.options : [], busy: true, error: '' });
  drawEditor();
  if (!same) {
    const row = slot('editor').querySelector('.sp-strip');
    row.scrollLeft = row.scrollTop = 0;
  }
  const request = { type: 'options', key: on, seed };
  if (edit.saved) {
    const pending = edit;
    const rows = await favorites.all();
    if (edit !== pending || edit.seed !== seed) return;
    // 普通图案只需要编号和种子。拆出的层还要知道从原球的哪一层取形状。
    request.saved = rows.flatMap(({ key, record }) => {
      if (key.startsWith('layer:')) return [{ key, record }];
      if (!key.startsWith('ball:')) return [];
      return [{ key, record: record ? { id: record.id, seed: record.seed } : null }];
    });
  }
  worker.postMessage(request);
}
function isolate(index) {
  state.only = index; dirty = true; drawRight(); drawControls();
  if (stacked.matches && (edit || current()?.layers.length > 1)) $('.sp-stage').scrollIntoView({ block: 'start' });
}
function startEdit(layer) {
  if (!on) return;
  const k = ordered(current()).findIndex((l) => l.id === layer);
  if (k < 0) return;
  if (edit) { edit.layer = layer; edit.error = ''; drawEditor(); }
  else { edit = { layer, saved: false }; options(current().changes?.[layer]?.seed ?? shelves.get(state.batch) ?? state.batch); }
  isolate(k);
}
function finishEdit() { edit = null; drawEditor(); isolate(null); drawStrip(); }
function replace(layer, choice) {
  if (on) worker.postMessage({ type: 'replace', key: on, layer, choice, seed: edit?.seed });
}
function step(n) {
  if (!balls.length) return;
  const i = balls.findIndex((x) => x.key === on);
  show(balls[(i + n + balls.length) % balls.length].key);
  slot('strip').querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** 挨着的全角标点（「。。。」）浏览器会挤成半个字宽，一个字一块的窄带就对不上格：分开一段段写 */
const runs = (t) => t.split(/(?<=[\u3000-\u303f\uff01-\uff60])(?=[\u3000-\u303f\uff01-\uff60])/u);
/** 几行字画成一张图（只要浓淡），掐掉四周的空。字一律纯白，自带颜色的表情符号最亮到 254，画球时靠这个分（paint.js 的 coloured） */
function letters(lines) {
  const H = 90, tall = H * 1.12, c = new OffscreenCanvas(10, 10), font = `500 ${H * 0.92}px ${face}`;
  let g = c.getContext('2d'); g.font = font; const size = (x) => runs(x).reduce((n, r) => n + g.measureText(r).width, 0);
  c.width = Math.ceil(Math.max(...lines.map((t) => size(t) + t.length * H * 0.06))) + H; c.height = tall * lines.length + H * 0.6;
  g = c.getContext('2d', { willReadFrequently: true }); g.font = font; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.letterSpacing = `${H * 0.06}px`;
  const lineAt = (i) => H * 0.3 + tall * i;
  lines.forEach((t, i) => { let x = (c.width - size(t)) / 2; for (const r of runs(t)) { g.fillText(r, x, lineAt(i + 0.5)); x += g.measureText(r).width; } });
  const { data, width: w, height: h } = g.getImageData(0, 0, c.width, c.height);
  let [x0, x1, y0, y1] = [w, 0, h, 0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 <= x0) return null;
  const cut = g.getImageData(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  // 每个字从哪到哪，空格是 null：一个字一块的窄带用
  const spans = lines.map((t) => { const left = (c.width - size(t)) / 2 - H * 0.03 - x0; let k = 0, done = ''; return marks(t).map((m) => { const a = left + k; done += m; k = size(done); return m.trim() ? [Math.max(0, a), Math.min(cut.width, left + k)] : null; }); });
  const px = cut.data, dot = (x, y) => (y * cut.width + x) * 4;
  spans.forEach((l, i) => { const [top, low] = [i, i + 1].map((k) => Math.max(0, Math.min(cut.height, Math.round(lineAt(k) - y0)))); for (const s of l) {
    if (!s) continue; let own = false; const each = (f) => { for (let y = top; y < low; y++) for (let x = Math.round(s[0]); x < Math.round(s[1]); x++) f(dot(x, y)); };
    each((o) => { own ||= px[o + 3] > 200 && Math.min(px[o], px[o + 1], px[o + 2]) < 250; }); each((o) => { for (let k = 0; k < 3; k++) px[o + k] = own ? Math.min(254, px[o + k]) : 255; });
  } });
  return { w: cut.width, h: cut.height, data: px, em: H, cuts: spans[0] };
}
/** 一个字一个字数：几个码点拼成的表情算一个 */
const cutter = globalThis.Intl?.Segmenter && new Intl.Segmenter('zh'), marks = (x) => (cutter ? [...cutter.segment(x)].map((s) => s.segment) : [...x]);
/** 一行的给灯牌，分了行的给大字：汉字一个算两格，一行最多这么多格，越长分得越多；英文按词分 */
function written(text) {
  const t = text.trim();
  if (!t) return null;
  const size = (x) => marks(x).reduce((n, c) => n + (c.charCodeAt(0) > 0x2e80 ? 2 : 1), 0), rows = size(t) <= 4 ? 1 : size(t) <= 12 ? 2 : 3, most = Math.ceil(size(t) / rows / 2) * 2, lines = [''];
  for (const w of t.match(/[\x21-\u2e7f]+|\s+|[^\x00-\u2e7f]+/gu).flatMap((x) => (x.charCodeAt(0) > 0x2e80 ? marks(x) : [x]))) { if (lines.at(-1).trim() && size(lines.at(-1).trim() + w) > most) lines.push(''); lines[lines.length - 1] += w; }
  const line = letters([t]);
  return line && { line, block: letters(lines.map((x) => x.trim()).filter(Boolean)) };
}
/** 放进来的图：第几张从 at 数起，一次选两张就前后各一张。读完再换，有一张坏的，好的照放 */
let filling = 0;
async function picture(files, at = 0) {
  const all = await Promise.allSettled(files.slice(0, 2 - at).map(load)), got = all.flatMap((x) => x.value ?? []), bad = all.find((x) => x.reason), had = !!state.pics[0];
  if (browsing || state.kind !== 'own') return;
  if (!got.length) throw bad.reason;
  state.badFile = ''; state.lead = 'pic'; got.forEach((pic, i) => setPic(at + i, pic));
  if (had) { drawBar('art'); faceTo(at); drawCrop(); dab({ type: 'crop' }); } else { state.crop = true; ask(); drawBar('art'); drawCrop(); }
  if (bad) badPicture(bad.reason, true);
}
/** 打不开的图：在按钮上说一声，过会儿变回去 */
let oops = 0;
function badPicture(e, some) { clearTimeout(oops); state.badFile = some ? '有一张图打不开' : e?.message === 'empty' ? '这张图是空的，换一张' : '这张图打不开，换一张'; drawBar('art'); oops = setTimeout(() => { state.badFile = ''; if (!diy()) drawBar('art'); }, 3000); }
/** 换掉、去掉、转了第 i 张：摆法从头来 */
function swapPic(i, pic) { setPic(i, pic); faceTo(i); drawCrop(); dab({ type: 'crop' }); }
function setPic(i, pic) { state.pics[i] = pic; state.cuts[i] = startOf(pic, 'two'); if (!i) state.cuts[2] = startOf(pic, 'round'); }
/** 动哪个框，就把球的那一面转过来：0 正面、1 背面、2 绕一圈（也从正面看） */
function faceTo(i) { time = 0; yaw = YAW + (i === 1 ? Math.PI : 0); pitch = 0; dirty = true; }

/** 三个框：0 正面的圆、1 背面的圆、2 绕一圈的长框（用第一张图） */
const picOf = (i) => state.pics[i === 1 ? 1 : 0], wayOf = (i) => (i === 2 ? 'round' : 'two');
/** 正看着的（换批的空当里是刚才那颗）能不能裁：是图拼的才能 */
let was = null;
const cropped = () => { const b = current() ?? (busy ? was : null); return state.kind === 'own' && state.pics[0] ? (b?.way ? b : busy && state.lead === 'pic' && !on ? { way: 'two' } : null) : null; };
/** 第 i 个框用哪张图、怎么摆。没有第二张，背面借正面那张：翻个镜像，接缝两边正好接上；透明底的四周本来就是一色，不翻，免得字反过来 */
const using = (i) => { const k = i === 1 && !state.pics[1] ? 0 : i, pic = picOf(k); return { k, pic, cut: state.cuts[k], flip: k !== i && !pic.ground }; };
/** 裁好的三张，没动过的不重裁 */
const ready = [];
const shots = () => { const [front, back, wide] = [0, 1, 2].map((i) => { const { k, pic, cut, flip } = using(i); if (ready[i]?.pic !== pic || ready[i].cut !== cut || ready[i].flip !== flip) ready[i] = { pic, cut, flip, got: cutOut(pic, cut, wayOf(k), flip) }; return ready[i].got; }); return { front, back, wide, seam: state.seam }; };
function drawCrop() {
  const b = !diy() && state.crop && cropped(), box = slot('crop');
  box.hidden = !b; if (!b) return;
  put('crop', cropBlock(state, b));
  // 用滚轮缩放的时候，刚拖过的滑杆还占着焦点，照样跟着走；手正按着的不动它
  box.querySelectorAll('[data-zoom]').forEach((x) => { const i = +x.dataset.zoom; if (!x.matches(':active')) x.value = slideOf(picOf(i), state.cuts[i].zoom); });
  const ink = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim();
  box.querySelectorAll('[data-crop]').forEach((c) => { const { k, pic, cut, flip } = using(+c.dataset.crop); sketch(c, pic, cut, wayOf(k), { seam: state.seam, belt: b.belt, flip, ink }); });
}
/** 第 i 个框换个摆法：框里马上变，球跟着变 */
function cutTo(i, cut) { faceTo(i); state.cuts[i] = fix(picOf(i), cut, wayOf(i)); drawCrop(); dab({ type: 'crop' }); }

/** 定制里有没有写在窄带上的字 */
const wordy = () => state.kind === 'own' && (!!state.text.trim() || !state.pics[0]);
/** 滑杆现在在哪。整球的半径没拖过就不写，照出来时那么大；推荐没有滑杆，是 null */
const whole = () => (state.kind === 'mix' || (state.size == null && !state.gap) ? null : { ...(state.size != null && { size: state.size }), ...(state.gap && { gap: state.gap }) });
const form = () => (wordy() ? { half: Math.max(info.wordy[0], state.half), radius: state.radius, ...whole() } : state.kind === 'band' ? { half: state.half, radius: state.radius, times: { ...state.times }, seed: state.batch } : state.kind === 'sail' ? { sails: state.sails, radius: state.orbit, seed: state.batch } : whole());
/** 这一批配色的次序：有主题的在前，素的在后，各自打乱 */
const order = (seed = state.batch) => { const all = shuffle(Object.keys(info.palettes), seed * 13 + 3); return [...all.filter((k) => !info.palettes[k].plain), ...all.filter((k) => info.palettes[k].plain)]; };
/** 出一批：形状、配色都重新随机，上一批挑的颜色、拖的格数不带过来。刷新、换分类回来的还是刚才那批（quota.js），more 点了「换一批」才换新的 */
function fresh(more = false) { const { seed, ids, again } = quota.batch(state.kind, state.batch + 1, more); if (!again && ['band', 'sail', 'own'].includes(state.kind)) saw(`+${state.kind}`); state.batch = seed; state.ids = ids; state.times = {}; state.paint = OWN; state.names = order(); ask(); drawBar(); $('.sp-pals').scrollLeft = 0; }
function ask() {
  if (edit) finishEdit();
  clearTimeout(wake); wake = 0; chars = marks(state.text.trim()).length;
  if (on) was = current(); balls = []; on = null; busy = true; wells = null; next = {}; say(''); id++;
  worker.postMessage({ type: 'batch', id, want: { kind: state.kind, seed: state.batch, paint: state.paint, names: state.names, count: COUNT, ids: state.ids, form: form(), ...(state.kind === 'own' && { text: written(state.text.trim() || (state.pics[0] ? '' : sampleText())), shots: state.pics[0] && shots(), lead: state.lead }) } });
  drawStrip(); drawControls();
  slot('strip').scrollTop = slot('strip').scrollLeft = 0;
  // 新的还没出来，右栏留着上一颗的数，但不能抄
  $('.nx-right').classList.add('stale'); $('[data-act="copy"]').disabled = true;
}
/** 拖着改的（颜色、滑杆）：正看着的那颗改好了再送下一次，中间的跳过 */
let sent = false, next = {}, held = false;
function dab(message) { if (sent) { next[message.type] = message; return; } sent = true; post(message); }
/** 裁图的等真要送了才裁 */
const post = (m) => worker.postMessage(m.type === 'crop' ? { type: 'crop', shots: shots(), first: on } : { ...m, first: on });
/** 还压着没送的先送掉，再抄：抄到的一定是最后选的颜色。记录要的配置也趁这时候备好，等复制完再看可能已经换了 */
function take(only) { Object.values(next).forEach(post); next = {}; worker.postMessage({ type: 'text', key: on, randomShell: true, only, meta: { tab: state.kind, lum: lum(), colors: state.paint.colors, only, chars, pics: state.pics.filter(Boolean).length, own: state.kind === 'own' ? id : null } }); }
const repaint = () => dab({ type: 'paint', paint: state.paint });
const reshape = () => dab({ type: 'shape', form: form() });
/** 滑杆停下来了：画不成的格数已经换成最近的，滑杆跟着挪过去 */
function settle() {
  const b = current(), x = $('[data-slide="n"]');
  if (!b?.band || held || sent || !x) return;
  if (state.times[b.id] != null) state.times[b.id] = b.n;
  x.value = b.n;
}
const soon = () => { clearTimeout(wake); wake = setTimeout(ask, 350); };

let asking = 0, refresh = 0;
const askWells = () => on && worker.postMessage({ type: 'wells', key: on });
const got = {
  ready: async (d) => { await soonest; info = d; state.kind = quota.last() ?? state.kind; put('kinds', kindBlock(state)); fresh(); },
  ball: (d) => {
    if (d.id !== id) return;
    balls.push({ key: d.key, ball: d.ball });
    if (['mix', 'one', 'many'].includes(state.kind) && quota.came(state.kind, d.ball.id)) saw(d.ball.id);
    drawStrip();
    if (!on) { show(d.key); settle(); }
  },
  option: (d) => {
    if (!edit || d.key !== on || d.seed !== edit.seed) return;
    if (edit.saved && !bookmarkState(d.ball).liked) return;
    const old = edit.options.find((x) => x.choice === d.choice);
    if (old) old.ball = d.ball;
    else edit.options.push({ choice: d.choice, ball: d.ball });
    drawEditor();
  },
  optionsDone: (d) => {
    if (!edit || d.key !== on || d.seed !== edit.seed) return;
    edit.busy = false;
    if (!edit.options.length && !edit.saved) edit.error = '没出来，点「换一批」';
    drawEditor();
  },
  replaceFailed: (d) => {
    if (d.key !== on) return;
    const error = '没能替换，换一个试试';
    if (edit) { edit.error = error; drawEditor(); } else say(error);
  },
  swap: (d) => {
    const b = itemFor(d.key);
    if (!b) return;
    b.ball = d.ball; drawStrip();
    if (d.key !== on) return;
    if (d.replaced != null) say('');
    if (edit && d.replaced != null) { edit.error = ''; drawEditor(); }
    main.set(b.ball.sphere); dirty = true; drawRight();
    if (d.styled) return;
    drawBar('band');
    // 裁图的时候一直在变，停手了再问底栏的颜色
    clearTimeout(asking); if (d.art) asking = setTimeout(askWells, 250); else askWells();
  },
  dabbed: () => {
    sent = false; const rest = Object.values(next); next = {}; rest.forEach(dab); settle();
    if (edit && !sent) {
      const was = edit, seed = edit.seed;
      clearTimeout(refresh);
      refresh = setTimeout(() => { if (was === edit && seed === edit.seed) options(seed); }, 180);
    }
  },
  wells: (d) => { if (d.key !== on) return; wells = d; drawBar('color'); },
  done: (d) => { if (d.id !== id) return; busy = false; drawStrip(); drawBar('library'); drawControls(); if (!d.got) { place(null); drawRight(); say('没出来，点「换一批」'); } },
  text: ({ text, only, copy: b, meta }) => copy(text, only).then((ok) => ok && copied(noteOf(b, meta), meta.own)),
};
/** 展签上的字等第一颗球来了再下：慢网上先让球出来 */
let labels = null;
worker.onmessage = ({ data }) => {
  if (data.type === 'ball') labels ??= loadOrigins().then(() => { if (current()) drawRight(); });
  if (browsing && data.type !== 'text') browsing.pending.push(data);
  else got[data.type]?.(data);
};
worker.onerror = (e) => { busy = false; drawStrip(); say(`出错了\n${e.message ?? ''}`); };
main.back = () => { dirty = true; };
/** 回复制成没成 */
async function copy(text, only) {
  let ok = true;
  try { await navigator.clipboard.writeText(text); } catch {
    const t = Object.assign(document.createElement('textarea'), { value: text });
    t.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.append(t); t.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    t.remove();
  }
  globalThis.lastText = text;
  const say2 = only == null ? $('[data-act="copy"] .nx-hot-t') : $(`[data-act="copy1"][data-v="${only}"]`), was = only == null ? '复制蓝图' : only === 'sail' ? '复制戴森云' : '复制这层';
  if (say2) { say2.textContent = ok ? '已复制' : '复制不了'; setTimeout(() => { say2.textContent = was; }, 1600); }
  return ok;
}

// 画球：一直转，每层的快慢是游戏的 1.5 倍（用户定），拖动换方向，滚轮缩放；看不见的时候不画
let still = false, yaw = YAW, pitch = 0, zoom = 1, time = 0, last = 0, dirty = true;
const cv = $('.sp-globe'), box = $('.sp-canvas'), ruler = $('.sp-ruler'), phone = matchMedia('(width <= 640px)');
let ruled = 0;
/** 直径那条线：量的是整颗球，单看一层时量那一层。球一直在转，数变了才重写 */
function rule(radius, wide) {
  ruler.hidden = !radius;
  if (!radius) return;
  if (radius !== ruled) { ruled = radius; ruler.innerHTML = inner(rulerOf(radius)); }
  box.style.setProperty('--diameter', `${wide.toFixed(1)}px`);
}
/** 白天画在白纸上；网站开着夜间模式就换夜里的画法，sky 是底下那层的底色。小图画在纯黑上，由 page.css 叠到格子的底色里 */
function look() {
  const night = document.documentElement.dataset.theme === 'dark', css = getComputedStyle(document.documentElement);
  for (const g of [main, small]) Object.assign(g.look, { space: night, paper: css.getPropertyValue('--paper').trim(), ink: css.getPropertyValue('--ink').trim(), sky: g === small ? '#000000' : css.getPropertyValue('--canvas').trim() });
  drawn = new WeakMap(); dirty = true;
  if (info) { drawCrop(); drawStrip(); drawEditor(); if (diy()) desk.redraw(); else if (current()) { drawLayers(current()); drawMotifs(); } }
}
new MutationObserver(look).observe(document.documentElement, { attributeFilter: ['data-theme'] });
function tick(t) {
  if (still) return;
  requestAnimationFrame(tick);
  const dt = Math.min(0.1, (t - last) / 1000); last = t;
  const w = box.clientWidth, h = box.clientHeight, r = Math.min(2, devicePixelRatio || 1);
  if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { main.size(w, h, r); dirty = true; }
  if (diy()) { if (desk.tick(dt * state.spin)) { time += dt * state.spin; dirty = true; } } else if (state.spin && facing == null) { time += dt * state.spin; dirty = true; }
  if (!dirty) return;
  dirty = false;
  const { margin, wide, fits } = room(w, h, zoom, phone.matches), m = main.model;
  rule(m && fits && (m.layers.length || m.rings.length) ? m.layers[state.only]?.R ?? m.far : 0, wide);
  const b = diy() ? desk.ball : current();
  main.frame({ yaw: yaw + (facing == null ? leanTo(b) : 0), pitch, zoom, time, only: state.only, margin, faint: faintOf(b), styles: b?.shellStyles, turns: diy() ? desk.turns() : null });
  if (diy()) desk.ring();
}
// 配色那一行：普通鼠标的滚轮也能横着滑；换了一批从头看起
slot('color').addEventListener('wheel', (e) => { const p = e.target.closest('.sp-pals'); if (p && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); p.scrollLeft += e.deltaY; } }, { passive: false });
// 用键盘走到边上的配色，滑进来看得见；鼠标点的不滑，免得点偏
slot('color').addEventListener('focusin', (e) => { if (e.target.matches('.sp-pal:focus-visible')) e.target.scrollIntoView({ inline: 'nearest', block: 'nearest' }); });
// 裁剪框：拖动挪位置，滚轮、两指缩放。手按着的时候球停下来，把这一面转到前面
let facing = null, grip = null;
const tips = new Map(), crops = slot('crop');
crops.addEventListener('pointerdown', (e) => {
  const c = e.target.closest?.('[data-crop]'), i = +c?.dataset.crop;
  if (!c || e.button || !picOf(i)) return;
  c.setPointerCapture(e.pointerId); tips.set(e.pointerId, [e.clientX, e.clientY]); grip = null; facing = i; faceTo(i);
});
crops.addEventListener('pointermove', (e) => {
  const was = tips.get(e.pointerId), i = facing;
  if (!was || i == null) return;
  if (e.pointerType === 'mouse' && !e.buttons) return dropTip(e);
  tips.set(e.pointerId, [e.clientX, e.clientY]);
  const c = e.target.closest('[data-crop]'), cut = state.cuts[i];
  if (tips.size === 2) { const [a, b] = [...tips.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (grip) cutTo(i, { ...cut, zoom: (grip[1] * d) / grip[0] }); else grip = [d, cut.zoom]; return; }
  cutTo(i, drag(picOf(i), cut, wayOf(i), e.clientX - was[0], e.clientY - was[1], (halfIn(c, wayOf(i)) * c.clientWidth) / c.width));
});
function dropTip(e) { tips.delete(e.pointerId); grip = null; if (!tips.size) facing = null; }
for (const k of ['pointerup', 'pointercancel']) crops.addEventListener(k, dropTip);
crops.addEventListener('wheel', (e) => { const c = e.target.closest('[data-crop]'), i = +c?.dataset.crop; if (!c || !picOf(i)) return; e.preventDefault(); cutTo(i, { ...state.cuts[i], zoom: state.cuts[i].zoom * Math.exp(-e.deltaY * 0.0015) }); }, { passive: false });
crops.addEventListener('keydown', (e) => { const c = e.target.closest('[data-crop]'), i = +c?.dataset.crop, d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!c || !d || !picOf(i)) return; e.preventDefault(); cutTo(i, drag(picOf(i), state.cuts[i], wayOf(i), d[0] * 4, d[1] * 4, 100)); });

let hold = null, pinch = null, moved = 0;
/** 点在画布的哪里 */
const spotOf = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const fingers = new Map();
cv.addEventListener('pointerdown', (e) => { if (e.button) return; cv.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); if (desk.held) desk.letGo(); moved = 0; if (diy() && fingers.size === 1 && desk.grab(...spotOf(e))) { hold = null; return; } hold = [e.clientX, e.clientY, yaw, pitch]; pinch = null; cv.classList.add('is-panning'); });
cv.addEventListener('pointermove', (e) => {
  if (!fingers.has(e.pointerId)) return;
  if (e.pointerType === 'mouse' && !e.buttons) return letGo(e); // 在窗口外面松的手
  fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (desk.held) return desk.drag(...spotOf(e));
  if (fingers.size === 2) { moved = 99; const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom = Math.max(0.5, Math.min(8, (pinch[1] * d) / pinch[0])); else pinch = [d, zoom]; dirty = true; return; }
  if (!hold) return;
  moved = Math.max(moved, Math.hypot(e.clientX - hold[0], e.clientY - hold[1]));
  const k = 0.006 / Math.max(1, zoom * 0.8);
  yaw = hold[2] - (e.clientX - hold[0]) * k * (Math.cos(pitch) < 0 ? -1 : 1); pitch = Math.max(-1.57, Math.min(1.57, hold[3] + (e.clientY - hold[1]) * k)); dirty = true;
});
function letGo(e) { const had = fingers.delete(e.pointerId); if (desk.held) desk.letGo(); else if (had && diy() && moved < 5 && !fingers.size && e.type === 'pointerup') desk.tap(); pinch = null; const f = [...fingers.values()][0]; hold = f ? [...f, yaw, pitch] : null; if (!f) cv.classList.remove('is-panning'); }
for (const k of ['pointerup', 'pointercancel']) cv.addEventListener(k, letGo);
// 滚轮同别的画布：先滚整页，在球上点过一次以后才缩放（ui/wheel.js）
const zooming = wheelArea(cv);
cv.addEventListener('wheel', (e) => { if (!zooming(e)) return; e.preventDefault(); zoom = Math.max(0.5, Math.min(8, zoom * wheelFactor(e, cv.clientHeight))); dirty = true; }, { passive: false });
cv.addEventListener('keydown', (e) => { const d = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.12], ArrowDown: [0, -0.12] }[e.key]; if (d && diy() && desk.nudge([Math.sign(d[0]), Math.sign(d[1])], e.repeat)) e.preventDefault(); else if (d) { yaw += d[0]; pitch = Math.max(-1.57, Math.min(1.57, pitch + d[1])); dirty = true; e.preventDefault(); } });

function recordOf(b, option = false) {
  const record = {
    id: b.id, seed: b.seed, form: option ? null : form(), batch: state.batch,
    changes: b.changes, shellStyles: b.shellStyles, palette: b.suit, ...(b.art && { art: true }), ...(b.told && { told: true }), slots: b.slots,
    colors: state.paint.colors,
  };
  if (!option && state.kind === 'own') {
    if (b.way) record.shots = shots();
    else record.text = written(state.text.trim() || sampleText());
  }
  return record;
}
function saveFavorite(row, target) {
  favorites.save(row.key, row.record); saved.add(row.key);
  if (target.layerKey) savedLayers.add(row.key);
  else likes.add(target);
}
function removeFavorite(target) {
  const key = bookmarkKey(target);
  if (!key) return;
  // 删除候选不撤销已经装到球上的图案。
  if (edit?.saved) edit.options = edit.options.filter((x) => bookmarkKey(x.ball) !== key);
  if (target.layerKey) savedLayers.delete(key);
  else likes.remove(target);
  favorites.remove(key); saved.delete(key);
  if (edit) drawEditor(); else drawStrip();
  if (state.only != null) drawRight();
}
function favorite(key) {
  const b = edit ? edit.options.find((x) => x.choice === key)?.ball : balls.find((x) => x.key === key)?.ball;
  if (!b) return;
  if (bookmarkState(b).liked) return removeFavorite(b);
  saveFavorite({ key: bookmarkKey(b), record: recordOf(b, !!edit) }, b);
}
function saveLayer(layer) {
  const b = current();
  if (!b || b.rings || ordered(b)[state.only]?.id !== layer) return;
  const target = layerTarget(b, layer);
  if (bookmarkState(target).liked) return removeFavorite(target);
  saveFavorite(layerBookmark(b, layer, recordOf(b)), target);
  drawRight();
  if (edit?.saved) options(-(++series));
}

/** 正看着的那颗，DIY 拿去拆开来改 */
function seenNow() {
  const b = current(), key = b && bookmarkKey(b);
  if (!key || (state.kind === 'own' && (wake || busy))) return null;
  return { key, record: recordOf(b), tab: b.rings ? 'sail' : b.band ? 'band' : b.layers.length > 1 ? 'many' : 'one' };
}
/** 收藏、取消收藏 DIY 左边的一张；回现在收没收 */
function star({ src: { key, record }, ball }) {
  const kept = marksOf({ src: { key }, ball }).liked;
  if (kept) { favorites.remove(key); saved.delete(key); if (key.startsWith('layer:')) savedLayers.delete(key); else likes.remove(ball); }
  else { favorites.save(key, record); saved.add(key); if (key.startsWith('layer:')) savedLayers.add(key); else likes.add(ball); }
  return !kept;
}
/** DIY 里收藏的有拼好的球、定制的字和图，不都有赞数：在收藏里的就算收了 */
const saved = new Set();
const marksOf = ({ src: { key }, ball }) => { const s = key.startsWith('layer:') || key.startsWith('mix:') ? { count: Number(saved.has(key)) } : likes.read(ball), liked = saved.has(key) || !!s.liked; return { liked, count: Math.max(Number(liked), s.count) }; };
const desk = createDesk({
  state, SPIN, put, slot, say, main, thumbs, info: () => info, lit, spend: quota.spend, likes: likes.load,
  worker: () => { const w = new Worker(WORKER); rank(w); return w; },
  here: diy, dirty: () => { dirty = true; },
  lens: () => { const w = box.clientWidth, h = box.clientHeight; return lens({ yaw, pitch, zoom, margin: room(w, h, zoom, phone.matches).margin, w, h }); },
  look: (o) => { yaw = o.yaw; pitch = o.pitch; dirty = true; },
  hint: $('.sp-hint'), mark: $('.sp-mark path'),
  batch: () => state.batch, order, nextNames, copy, star, marks: marksOf, saved,
  favorites,
  howOpen: () => $('.sp-howto')?.open,
  minis: drawMinis,
  see: (q) => { if (stacked.matches) $(q).scrollIntoView({ block: 'start' }); },
  copyable: (ok, sub) => { $('.nx-right').classList.remove('stale'); $('[data-act="copy"]').disabled = !ok; $('.nx-right .nx-hot-s').textContent = sub; },
});
function openDIY() {
  if (diy() || !info) return;
  if (wake) ask();
  clearTimeout(asking);
  const { only, names } = state, seen = seenNow(), strip = slot('strip');
  browsing = { only, names, scroll: [strip.scrollLeft, strip.scrollTop], pending: [] };
  state.only = null;
  slot('crop').hidden = true;
  desk.enter(seen, current());
}
function browse() {
  if (!diy()) return;
  const { only, names, pending, scroll } = browsing;
  desk.leave();
  browsing = null;
  Object.assign(state, { only, names });
  put('kinds', kindBlock(state));
  say(''); main.set(current()?.sphere ?? null); dirty = true;
  if (current() || !busy) drawRight(); else { $('.nx-right').classList.add('stale'); $('[data-act="copy"]').disabled = true; }
  drawBar(); drawCrop(); drawStrip(); drawControls();
  for (const d of pending) got[d.type]?.(d);
  slot('strip').scrollTo(...scroll);
  askWells();
}
/** 配色那一行往后翻一屏，至少 least 套 */
function nextNames(least = 1) {
  const row = $('.sp-pals'), edge = row.getBoundingClientRect().left + row.clientWidth, n = Math.max(least, [...row.children].filter((x) => x.getBoundingClientRect().right + row.scrollLeft <= edge).length);
  return [...state.names.slice(n), ...state.names.slice(0, n)];
}
const act = {
  set: ({ k, v }) => { if (state[k] === v) return; state[k] = v; state.size = null; state.gap = 0; put('kinds', kindBlock(state)); fresh(); },
  palette: ({ v }) => { const { from, colors, own } = state.paint; state.paint = { ...OWN, own, from: from === v && !colors.some(Boolean) ? null : v }; drawBar('color'); repaint(); },
  swap: () => { state.names = nextNames(balls.length); state.paint = { ...OWN, own: state.names }; drawBar('color'); $('.sp-pals').scrollLeft = 0; repaint(); },
  file: ({ v }) => { filling = +v; $('.sp-art input[type=file]').click(); },
  nopic: ({ v }) => { if (v) { swapPic(1, null); return; } state.pics = [null, null]; state.crop = false; drawBar('art'); drawCrop(); ask(); },
  crop: () => { const b = current()?.way ? null : balls.find((x) => x.ball.way); state.crop = !!b || !cropped() || !state.crop; if (b) show(b.key); drawBar('art'); drawCrop(); },
  turn: ({ v }) => swapPic(+v, turned(state.pics[+v])),
  browse: () => edit && optionTab(false),
  diy: () => edit ? optionTab(true) : openDIY(),
  bookmark: ({ v }) => favorite(v),
  saveLayer: ({ v }) => saveLayer(+v),
  step: ({ v }) => step(+v),
  spin: () => { state.spin = state.spin ? 0 : SPIN; drawControls(); },
  edit: ({ v }) => startEdit(+v),
  finish: finishEdit,
  options: () => quota.spend() && options(),
  restore: ({ v }) => replace(+v, null),
  replace: ({ v }) => edit && replace(edit.layer, v),
  all: () => isolate(null),
  shell: ({ v }) => setShell(+v === 0 ? null : +v - 1),
  more: () => quota.spend() && fresh(true),
  pick: ({ v }) => show(v),
  only: ({ v }) => {
    if (edit && state.only !== +v) startEdit(ordered(current())[+v].id);
    else isolate(state.only === +v ? null : +v);
  },
  compare: () => { if (state.only == null) startEdit(edit.layer); else isolate(null); },
  copy: () => on && take(null),
  copy1: ({ v }) => on && take(Number(v)),
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) (diy() ? { ...desk.acts, browse } : act)[b.dataset.act]?.(b.dataset, b); });
document.addEventListener('change', (e) => { if (diy() && (e.target.dataset?.slide || e.target.dataset?.color)) desk.rest(); const f = e.target.type === 'file' ? [...e.target.files] : []; if (f.length) { picture(f, filling).catch(badPicture); e.target.value = ''; } });
document.addEventListener('keydown', (e) => {
  if (diy() && !e.target.matches?.('input:not([type=range], [type=color])') && desk.key(e)) e.preventDefault();
  if (e.key !== 'Escape') return;
  if (diy()) desk.escape(); else if (edit) finishEdit();
});
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function typed(e) {
  const { in: k, color, slide, zoom: frame } = e.target.dataset ?? {}, v = e.target.value;
  if (diy() && !k) { desk.typed(e.target); return; }
  if (frame) { cutTo(+frame, { ...state.cuts[frame], zoom: zoomOf(picOf(+frame), +v) }); return; }
  if (slide === 'seam') { state.seam = Number(v); drawCrop(); dab({ type: 'crop' }); return; }
  if (color) { state.paint = { ...state.paint, colors: state.paint.colors.map((c, i) => (i === +color ? rgb(v) : c)) }; drawBar('color'); repaint(); }
  if (slide) { if (slide === 'n') state.times[current()?.id] = Number(v); else state[slide] = slide === 'sails' ? SAILS[v] : Number(v); drawBar('band'); reshape(); }
  if (!k || e.isComposing || state[k] === v) return; // 拼音还没选字
  state[k] = v; if (k === 'text') state.lead = 'text';
  if (k === 'lum') drawRight(); else soon();
}
// 手按在滑杆上的时候不去挪它
document.addEventListener('pointerdown', (e) => { held = !!e.target.dataset?.slide; }, true);
for (const k of ['pointerup', 'pointercancel']) document.addEventListener(k, () => { held = false; setTimeout(settle); }, true);
// 取色的窗口关了，把那一格补成最新的
document.addEventListener('focusout', (e) => { if (e.target.dataset?.color) setTimeout(() => (diy() ? desk.color() : drawBar('color'))); });
document.addEventListener('input', typed);
document.addEventListener('compositionend', typed);
look(); wireTopbar(undefined, { tool: 'sphere' }); begin(version);
requestAnimationFrame(tick);
/** 给画册拍照用：画一颗、存成 PNG */
async function photo(sphere, { side = 560, yaw: a = YAW, pitch: p = 0 } = {}) {
  main.set({ ...sphere, layers: sphere.layers.map((l) => ({ ...l, cells: l.cells?.map((c) => c || [0, 0, 0, 0]) })) }); main.size(side, side, 2); main.frame({ yaw: a, pitch: p, margin: 0.9 });
  return cv.toDataURL('image/png');
}
globalThis.sphereLab = { photo, halt: () => { still = true; worker.terminate(); desk.halt(); }, state, main, desk, get balls() { return balls; }, idle: () => !!info && (diy() ? desk.idle() : !busy), picture, pose: (o) => { if (o.yaw != null) yaw = o.yaw; if (o.pitch != null) pitch = o.pitch; if (o.zoom != null) zoom = o.zoom; if (o.time != null) time = o.time; dirty = true; } };
