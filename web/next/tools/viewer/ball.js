// 戴森球蓝图（DYBP: 开头）：解开、算数，和画布上那个能转的球。贴了这种蓝图才下（main.js 用 import() 取）。
// 画法（用户 12/30 从四张样图里挑的 4 号）：一层一种颜色，颜色同右栏的层号；作者自己上过色的照作者的颜色，层号改成空心圈。
// 一片一片盖上去；朝里的那面淡，朝外的那面深。恒星在正中，画成一个小圈。
// 还没画的：壳上逐格涂的颜色、壳的花纹、有层的球外面的戴森云
import { readSphere } from '../../../../src/codec/sphere.js';
import { sphereLayers, swarmRings, watts, stressLevel } from '../../../../src/view/sphere.js';
import { shortVersion } from '../../lib/blueprint.js';
import { dim } from '../../ui/panel.js';
import { wheelArea, wheelFactor } from '../../ui/wheel.js';
import { num } from '../../lib/format.js';

/** 解开一段戴森球蓝图。细胞点、帆和发电先空着（null），由 counter 数完填上 */
export function readBall(text) {
  const d = readSphere(text), rings = swarmRings(d);
  const layers = sphereLayers(d).map((l) => ({ ...l, cp: null, watts: null }));
  const sum = (f) => layers.reduce((a, l) => a + f(l), 0);
  return {
    kind: d.kind, version: shortVersion(d.version), length: text.length, level: layers.length ? stressLevel(d) : 0, layers, rings,
    far: layers.at(-1)?.radius ?? rings.at(-1)?.radius ?? 0,
    sp: sum((l) => l.sp), cp: null, watts: null,
    nodes: sum((l) => l.nodes), frames: sum((l) => l.frames.length), shells: sum((l) => l.shells.length),
    own: layers.some((l) => l.shells.some((s) => s.color) || l.frames.some((f) => f.color) || l.dots.some((n) => n.color)),
  };
}
/** 数细胞点：绝大多数几十毫秒，壳又大又叠的要几秒，所以一段一段数。返回的函数给它几毫秒就数多久，数完回 true、数都填进 b */
export function counter(b) {
  const all = (function* () {
    for (const l of b.layers) {
      let n = 0;
      for (const c of l.cells()) { n += c; yield; }
      l.cp = n;
      l.watts = watts(l.sp, n);
    }
    b.cp = b.layers.reduce((a, l) => a + l.cp, 0);
    b.watts = b.layers.reduce((a, l) => a + l.watts, 0);
  })();
  return (ms) => {
    const end = performance.now() + ms;
    do { if (all.next().done) return true; } while (performance.now() < end);
    return false;
  };
}

const YAW = 0.35; // 开头的样子：平着看赤道，稍微转一点
const TOP = 76, BOTTOM = 52, EDGE = 24; // 画布上边留给直径尺寸线，下边留给那行提示

const rgb = (c) => (c[0] === '#' ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : (c.match(/[\d.]+/g) ?? [0, 0, 0]).slice(0, 3).map(Number));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const css = (c, a) => `rgba(${c.join()},${a})`;

/** 现在这套深浅色里的颜色 */
function palette() {
  const s = getComputedStyle(document.documentElement), v = (n) => rgb(s.getPropertyValue(n).trim());
  return { ink: v('--ink'), paper: v('--paper'), plain: v('--ink3'), layer: Array.from({ length: 8 }, (_, i) => v(`--belt-${i + 1}`)) };
}

/** 摊平成一片片：每片 { a 坐标（x y z 连着放，没连框架的节点只有一个点）, face 是壳, i 从里数第几层, c 用第几号颜色（同层号）, R, color } */
const piecesOf = (b) => (b.layers.length
  ? b.layers.flatMap((l, i) => [[l.shells, true], [l.frames, false], [l.dots, false]].flatMap(([list, face]) => list.map((x) => ({ a: Float32Array.from(x.p.flat()), face, i, c: l.id - 1, R: l.radius, color: x.color }))))
  : b.rings.flatMap((r, i) => Array.from({ length: 24 }, (_, k) => ({ a: Float32Array.from(r.p.slice(k * 3, k * 3 + 4).flat()), face: false, i, c: i, R: r.radius, color: r.color }))));

/** 这些片的正中 o 和从正中到最远处 r：转着看时绕正中转，花、碗这类只有半边的也画得满。太小的（南瓜把）最多放大到四倍 */
function middle(pieces, only, R) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], mine = pieces.filter((q) => only == null || q.i === only);
  for (const { a } of mine) for (let i = 0; i < a.length; i++) { const v = a[i], j = i % 3; if (v < lo[j]) lo[j] = v; if (v > hi[j]) hi[j] = v; }
  const o = lo.map((v, i) => (v + hi[i]) / 2);
  let r = 0;
  for (const { a } of mine) for (let i = 0; i < a.length; i += 3) r = Math.max(r, Math.hypot(a[i] - o[0], a[i + 1] - o[1], a[i + 2] - o[2]));
  return { o, r: Math.max(r, R / 4) };
}

/** 画一张：pieces 里的（only 给了就只画那一层），at.o 在 cx、cy，k 一米几像素；返回恒星在哪 */
function paint(g, b, pieces, C, { x: midX, y: midY, at, k, yaw, pitch, only = null, thin = 1 }) {
  const cy1 = Math.cos(yaw), sy1 = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), order = [], colors = new Map();
  const [ox, oy, oz] = at.o, ot = oz * cy1 - ox * sy1, cx = midX - (ox * cy1 + oz * sy1) * k, cy = midY + (oy * cp + ot * sp) * k;
  for (const q of pieces) {
    if (only != null && q.i !== only) continue;
    const { a } = q, xy = new Float32Array((a.length / 3) * 2);
    let z = 0;
    for (let i = 0, j = 0; i < a.length; i += 3, j += 2) {
      const x = a[i], y = a[i + 1], w = a[i + 2], t = w * cy1 - x * sy1;
      xy[j] = cx + (x * cy1 + w * sy1) * k;
      xy[j + 1] = cy - (y * cp + t * sp) * k;
      z += t * cp - y * sp;
    }
    z = (z * 3) / a.length;
    // 一层套一层：背面从外往里画，正面从里往外画；同一层里先画远的，框架压在同一处的壳上面
    order.push({ q, xy, z, sort: (z > 0 ? q.i + 1 : -q.i - 1) * 1e7 + (q.face ? z : z - 1) });
  }
  order.push({ sun: true, sort: 0 });
  order.sort((m, n) => n.sort - m.sort);
  const base = (q) => q.color ?? (b.own ? C.plain : C.layer[q.c % 8]);
  // 作者上的颜色和纸差不多深浅的（夜里的黑、白天的白），线往墨色多混一点，不然看不见
  const light = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, faint = (c) => Math.abs(light(c) - light(C.paper)) < 60;
  // 同一种颜色、同一档远近的只算一次
  const tone = (q, back, near) => {
    const key = `${q.color ? q.color.join() : q.i}|${q.face}|${back}|${near}`;
    let t = colors.get(key);
    if (!t) {
      const c = base(q);
      colors.set(key, t = q.face
        ? { fill: css(mix(c, C.paper, back ? 0.62 : 0.12 + 0.18 * (1 - near / 6)), 0.95), line: css(mix(c, C.ink, back ? 0.25 : 0.6), back ? 0.7 : 1), w: (back ? 0.7 : 1) * thin }
        : { line: css(mix(c, C.ink, faint(c) ? (back ? 0.5 : 0.65) : back ? 0.1 : 0.4), back ? 0.5 : 0.95), w: (back ? 0.7 : 1.1) * thin });
    }
    return t;
  };
  g.lineJoin = 'round';
  for (const { q, xy, z, sun } of order) {
    if (sun) {
      const r = Math.max(3 * thin, 900 * k);
      g.fillStyle = css(C.paper, 1); g.strokeStyle = css(C.ink, 1); g.lineWidth = 1.5 * thin;
      g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); g.stroke();
      continue;
    }
    const t = tone(q, z > 0, Math.min(6, Math.round((Math.abs(z) / q.R) * 6)));
    g.beginPath();
    if (xy.length === 2) { g.arc(xy[0], xy[1], 2.2 * thin, 0, 7); g.fillStyle = t.line; g.fill(); continue; }
    g.moveTo(xy[0], xy[1]);
    for (let i = 2; i < xy.length; i += 2) g.lineTo(xy[i], xy[i + 1]);
    if (q.face) { g.closePath(); g.fillStyle = t.fill; g.fill(); }
    g.strokeStyle = t.line; g.lineWidth = t.w;
    g.stroke();
  }
  return [cx, cy];
}
/** 画布照屏幕的像素密度开，返回能直接按 CSS 像素画的 g */
function open(cv, w, h, r = globalThis.devicePixelRatio || 1) {
  const W = Math.round(w * r), H = Math.round(h * r);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const g = cv.getContext('2d');
  g.setTransform(r, 0, 0, r, 0, 0);
  g.clearRect(0, 0, w, h);
  return g;
}

/**
 * 画布上的球：拖动转、滚轮和双指缩放、方向键转。cv 画布，ruler 放直径尺寸线的地方；onZoom(百分之几)、free() 大图铺满时滚轮不用先点
 */
export function createBall({ cv, ruler, onZoom, free }) {
  let b = null, pieces = [], C = null, only = null, at = null, k = 0, fitted = true, yaw = YAW, pitch = 0, raf = 0;
  const radius = () => (only == null ? b.far : b.layers[only].radius);
  const fit = () => Math.max(1e-6, Math.min(cv.clientWidth - 2 * EDGE, cv.clientHeight - TOP - BOTTOM) / (2 * at.r));
  const mid = () => [cv.clientWidth / 2, TOP + (cv.clientHeight - TOP - BOTTOM) / 2];
  function draw() {
    raf = 0;
    if (!b || !cv.clientWidth) return;
    if (fitted) k = fit();
    const [x, y] = mid(), wide = 2 * radius() * k;
    const [sun] = paint(open(cv, cv.clientWidth, cv.clientHeight), b, pieces, C, { x, y, at, k, yaw, pitch, only });
    // 尺寸线量的是整个球的直径；放大到画布外面、或图画到它上面了就收起来
    ruler.hidden = Math.abs(sun - x) + wide / 2 > cv.clientWidth / 2 - 8 || at.r * k > y - TOP + 2;
    ruler.style.left = `${sun.toFixed(1)}px`;
    ruler.style.width = `${wide.toFixed(1)}px`;
    onZoom(Math.round((k / fit()) * 100));
    // 手机、平板：整个看着时竖着划照常滚页面，放大了才全归球（同蓝图画布 web/src/viewer.js）
    cv.style.touchAction = !free() && k <= fit() * 1.005 ? 'pan-y' : 'none';
  }
  const again = () => { raf ||= requestAnimationFrame(draw); };
  function zoomBy(f) {
    if (!b) return;
    const f0 = fit();
    k = Math.max(f0 * 0.5, Math.min(f0 * 12, k * f));
    fitted = Math.abs(k / f0 - 1) < 0.005;
    again();
  }
  const turn = (dx, dy) => { yaw -= dx; pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitch + dy)); again(); };

  const down = new Map();
  let from = null; // 手指刚落下时的朝向：浏览器接过去滚页面了就转回来
  cv.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    if (!down.size) from = [yaw, pitch];
    down.set(e.pointerId, [e.clientX, e.clientY]);
    cv.setPointerCapture(e.pointerId);
    cv.classList.add('is-panning');
  });
  cv.addEventListener('pointermove', (e) => {
    const was = down.get(e.pointerId);
    if (!was || !b) return;
    const now = [e.clientX, e.clientY], other = [...down].find(([id]) => id !== e.pointerId)?.[1];
    if (other) { // 两根手指：只缩放
      const d = (p) => Math.hypot(p[0] - other[0], p[1] - other[1]);
      if (d(was) > 0) zoomBy(d(now) / d(was));
    } else { // 手指走多远，球面跟着走多远；放大了转得慢
      const per = 1 / Math.max(120, at.r * k);
      turn((now[0] - was[0]) * per, (now[1] - was[1]) * per);
    }
    down.set(e.pointerId, now);
  });
  for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, (e) => { down.delete(e.pointerId); if (!down.size) cv.classList.remove('is-panning'); });
  cv.addEventListener('pointercancel', () => { if (b && from) { [yaw, pitch] = from; from = null; again(); } });
  // 第二根手指落下就归球，免得竖着捏被当成滚页面
  cv.addEventListener('touchstart', (e) => { if (b && e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });
  const zooming = wheelArea(cv, free);
  cv.addEventListener('wheel', (e) => { if (b && zooming(e)) { e.preventDefault(); zoomBy(wheelFactor(e, cv.clientHeight)); } }, { passive: false });
  const KEYS = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] };
  cv.addEventListener('keydown', (e) => {
    if (!b || e.ctrlKey || e.metaKey || e.altKey) return;
    if (KEYS[e.key]) turn(...KEYS[e.key]);
    else if (e.key === '+' || e.key === '=') zoomBy(1.25);
    else if (e.key === '-') zoomBy(0.8);
    else if (e.key === '0') api.fit();
    else return;
    e.preventDefault();
  });
  new ResizeObserver(() => { if (b) draw(); }).observe(cv);

  let small = null, mids = []; // 右栏那几张小图的外框
  function thumbs() {
    if (!b || !small) return;
    small.querySelectorAll('.vw-ly-pic').forEach((el, i) => {
      const w = el.clientWidth, h = el.clientHeight;
      if (w) paint(open(el, w, h), b, pieces, C, { x: w / 2, y: h / 2, at: mids[i], k: (Math.min(w, h) / 2 - 1) / mids[i].r, yaw: YAW, pitch: 0, only: i, thin: 0.55 });
    });
  }
  addEventListener('themechange', () => { if (b) { C = palette(); draw(); thumbs(); } });

  const aim = () => { at = only == null ? middle(pieces, null, b.far) : mids[only]; ruler.innerHTML = String(dim(`直径 ${num(2 * radius(), 0)} 米`)); };
  const api = {
    /** 换一张；side 是右栏（小图画在里面） */
    set(next, side) {
      b = next; pieces = piecesOf(b); C = palette(); small = side; mids = b.layers.map((l, i) => middle(pieces, i, l.radius)); only = null; fitted = true; yaw = YAW; pitch = 0;
      aim(); draw(); thumbs();
    },
    clear() { b = null; pieces = []; ruler.innerHTML = ''; },
    /** 单看一层（null 是全部）。放大过的不自己缩回去（用户 12/29）：放大了几成照旧，里外几层大小差得多，照原来的米数会一下跳到几百倍 */
    floor(i) { const z = k / fit(); only = i; aim(); k = fit() * z; draw(); },
    fit() { fitted = true; yaw = YAW; pitch = 0; again(); },
    zoomBy,
    /** 照现在的样子出一张 PNG，底是纸的颜色 */
    png() {
      const out = document.createElement('canvas'), w = cv.clientWidth, h = cv.clientHeight, g = open(out, w, h, 2), [x, y] = mid();
      g.fillStyle = css(C.paper, 1); g.fillRect(0, 0, w, h);
      paint(g, b, pieces, C, { x, y, at, k, yaw, pitch, only });
      return new Promise((done, fail) => { out.toBlob((x) => (x ? done(x) : fail(new Error('PNG'))), 'image/png'); });
    },
  };
  return api;
}
