// 星图（中间那块）：从上往下看的星区，离母星的远近照真实距离；滚轮、拖动、双指缩放平移，点星选中，双击或放大推过头进它的星系，
// 星系里缩小推过头退回星区。缩放、名字让位、星系里行星怎么排都照旧版 web/src/seed-app.js 的 createStarMap 原样搬来（那个文件冻结，新版不引它）。
// 两种画法：
// - 特效关着（paper）：样图 5 的白纸星图（look.js）——6、12 ly 两个深色圈、每 2 ly 一个浅圈，过母星的十字轴和刻度，名字描纸色的边，
//   珍奇图标挂在名字后面，选中的星从母星拉一条尺寸线；全部那档只写最近的 O 星、蓝巨星、黑洞、中子星、白矮星；
// - 特效开着（orig）：网站原来的星空原样（sky.js，用到才下）——星云、背景小星、写实的星和行星、原来的名字，铺满整个窗口、
//   在页面后面（page.css 的 html.sd-fx）。镜头还是对着中间那块画布：名字只写在画布里，比例尺在画布左下角（评审 12/17 的改法）
import { starKind, starKindName, themeName } from '../../../../src/seed/index.js';
import { RARE_ITEM, RARES, hasRare } from '../../../src/seed-scan.js';
import { icon } from '../../ui/icon.js';
import { esc } from '../../ui/html.js';
import { wheelArea, REACH } from '../../ui/wheel.js';
import { planeXY, constellations, SUN_R, systemOf, layoutSystem, twinkleOf, twinkle } from './orbit.js';
import { starSvg as paperStar, bodySvg, sunSvg, dotR as paperDotR } from './look.js';
import { starName, tagsOf, itemsOf, SPECIAL } from './facts.js';
import { rareItem } from './conds.js';
import { tn } from './names.js';

const ly = (d) => `${d.toFixed(1)} ly`;
const f1 = (x) => x.toFixed(1);
const MAX_NAMES = 18; // 星区里一屏最多写几个名字（用户 12/10）
const R_MIN = 2.2; // 放大到看得见的半径只剩这么多光年为止，再往里推 PUSH 倍进星系
const R_OUT = 3; // 星系里缩小推过头，退回星区落在这么远
const PUSH = Math.log(1.35);
const FOLLOW_WHEEL = 120;
const FOLLOW_HAND = 70;

/**
 * host：中间那块画布（镜头对着它的中心）。回调：onSelect(i) 点了第 i 颗星；onRange(near) 看得近不近（珍奇图标自动开关）；
 * onTab(t) 底栏该亮哪一档（'1'、'6'、'12'、'all'）；onSys(星系里吗)；onFx(开了没有, 为什么) 特效换了、开不了（none）、画着画着丢了（lost）、没下下来（net）、太慢自动关了（auto）
 */
export function createStarMap({ host, onSelect, onRange, onTab, onSys, onFx }) {
  const box = document.createElement('div');
  box.className = 'sd-map paper';
  box.tabIndex = 0;
  box.setAttribute('aria-label', '星图：拖动移动，滚轮缩放，点星星看详情，双击星进它的星系');
  box.innerHTML = '<svg class="pp-dust" aria-hidden="true"></svg><svg class="sd-svg" aria-hidden="true"></svg><div class="sd-labs"></div>';
  host.append(box);
  const dustSvg = box.firstElementChild;
  const svg = dustSvg.nextElementSibling;
  const labels = box.lastElementChild;

  let skin = 'paper'; // paper 特效关着；orig 特效开着（原来的星空）
  let O = null; // sky.js（特效那块，用到才下）
  let nebula = null, real = null, dust = null, scaleBar = null;
  let night = document.documentElement.getAttribute('data-theme') === 'dark';
  let g = null;
  let sel = 0;
  let sysOn = false;
  let tab = '12';
  let preset = '12';
  let center6 = 0;
  // 镜头：W、H 是画布（host）的大小，FX、FY 是画布在星图层（box）里的位置；特效关着时两个一样大，开着时星图层铺满窗口
  let W = 1, H = 1, BW = 1, BH = 1, FX = 0, FY = 0;
  let raf = 0;
  let nearShown = null;
  let tween = null;
  let goal = null;
  let goalAt = 0;
  let push = 0;
  let backTo = null;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let onScreen = true;
  let clock = 0;
  let clockKey = '';
  let last = 0;
  const spinning = () => sysOn && !!sys && !still.matches && onScreen && document.visibilityState === 'visible';
  const view = { cx: 0, cy: 0, k: 1 };
  let nodes = [];
  let order = [];
  let bright = [];
  let cons = [];
  let conG = null;
  let conPaths = [];
  let consOn = true;
  let el = {}; // 这一套画法里要每帧改的那几个元素
  let glowAt = '';
  let dimAt = '';
  let sys = null;
  let rareAll = false;
  let rareOnly = null;
  let tinyAt = null; // 白纸那套：现在是不是全部那档（主序星画成小点）

  const ds = () => Math.min(1, Math.max(0.6, Math.min(W, H) / 640)); // 星图小（手机）时星点跟着缩小
  const half = () => Math.min(W, H) / 2;
  const ramp = (a, b, R) => {
    const t = Math.min(1, Math.max(0, Math.log(R / a) / Math.log(b / a)));
    return t * t * (3 - 2 * t);
  };
  function fitView(m) {
    if (m === '1') return { cx: 0, cy: 6, k: 1 };
    if (m === '6' || m === '12') {
      const n = nodes[m === '6' ? center6 : 0];
      return { cx: n.wx, cy: n.wy, k: Math.max(0.5, (half() - 30) / Number(m)) }; // 12 ly 那档一光年 28 像素（样图：画布高 732）
    }
    const b = [-13, -13, 13, 13];
    for (const n of nodes) {
      b[0] = Math.min(b[0], n.wx - 1);
      b[1] = Math.min(b[1], n.wy - 1);
      b[2] = Math.max(b[2], n.wx + 1);
      b[3] = Math.max(b[3], n.wy + 1);
    }
    const k = Math.max(0.5, Math.min((W - 140) / (b[2] - b[0]), (H - 32) / (b[3] - b[1])));
    return { cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, k };
  }
  const kRange = () => (sysOn ? [0.5, 6] : [Math.min(fitView('all').k, fitView('12').k) * 0.6, half() / R_MIN]);
  /** 现在该亮哪一档：星系里面是 1；星区里 R 不超过 9 是 6 ly，不超过 18 是 12 ly，再远是全部（分界夹在两档之间） */
  function tabOf() {
    if (sysOn) return '1';
    const R = half() / view.k;
    const [r6, r12, ra] = ['6', '12', 'all'].map((m) => half() / fitView(m).k);
    if (R <= Math.min(9, Math.sqrt(r6 * r12))) return '6';
    return R <= Math.min(18, Math.sqrt(r12 * Math.max(ra, r12))) ? '12' : 'all';
  }
  function fit(m = sysOn ? '1' : (preset ?? tab)) {
    tween = null;
    goal = null;
    pokeRings();
    push = 0;
    Object.assign(view, fitView(m));
    preset = m;
    redraw();
  }
  function animateTo(m) {
    pokeRings();
    push = 0;
    preset = m;
    if (still.matches) return fit(m);
    goal = null;
    tween = { a: { ...view }, b: fitView(m), t0: performance.now(), dur: 300 };
    redraw();
  }
  function tweenView({ a, b }, e) {
    const k = Math.exp(Math.log(a.k) + Math.log(b.k / a.k) * e);
    if (Math.abs(Math.log(b.k / a.k)) < 0.02) return { k, cx: a.cx + (b.cx - a.cx) * e, cy: a.cy + (b.cy - a.cy) * e };
    const px = (a.cx * a.k - b.cx * b.k) / (a.k - b.k);
    const py = (a.cy * a.k - b.cy * b.k) / (a.k - b.k);
    return { k, cx: px - ((px - a.cx) * a.k) / k, cy: py - ((py - a.cy) * a.k) / k };
  }
  function redraw() {
    if (!raf) raf = requestAnimationFrame(frame);
  }
  function frame(now) {
    raf = 0;
    if (tween) {
      const t = Math.min(1, Math.max(0, (now - tween.t0) / tween.dur));
      Object.assign(view, tweenView(tween, 1 - (1 - t) ** 3));
      if (t >= 1) {
        Object.assign(view, tween.b);
        tween = null;
      }
    }
    if (goal) follow(now);
    if (spinning()) {
      if (last) clock += Math.min(now - last, 100) / 1000;
      last = now;
      raf = requestAnimationFrame(frame);
    } else last = 0;
    if ((tween || goal) && !raf) raf = requestAnimationFrame(frame);
    draw(now);
  }
  function follow(now) {
    const dt = goalAt ? Math.min(64, now - goalAt) : 16;
    goalAt = now;
    const e = still.matches ? 1 : 1 - Math.exp(-dt / goal.tau);
    const b = { cx: goal.cx, cy: goal.cy, k: goal.k };
    const next = tweenView({ a: { ...view }, b }, e);
    const near = Math.abs(Math.log(b.k / next.k)) * half() < 0.3 && Math.hypot(b.cx - next.cx, b.cy - next.cy) * b.k < 0.3;
    Object.assign(view, near ? b : next);
    if (near) goal = null;
  }
  function aim(tau) {
    if (!goal) {
      goal = { ...view, tau };
      goalAt = 0;
    }
    goal.tau = tau;
    return goal;
  }
  const wake = () => spinning() && redraw();

  // 「6 ly」「12 ly」两个圈（特效开着时）平时不画：拖动、缩放、换档时淡入，停手 1.6 秒淡出；鼠标停在底栏 6 ly、12 ly 上时一直显示（同旧版）
  let ringT = 0;
  function pokeRings(ms = 1600) {
    box.classList.add('rings-on');
    clearTimeout(ringT);
    ringT = setTimeout(() => box.classList.remove('rings-on'), ms);
  }

  // ---------- 特效那套的零件（第一次打开特效时建） ----------
  let dustKey = '';
  let dustMoves = false;
  // 背景小星分三层，远的小、暗、挪得慢，近的大、亮、挪得快（用户 12/25「再加两层？每层运动速率不一样」）：move 是跟着星图挪多少（星图是 1），
  // part 占几成，size、light 大小和明暗打几折。总数比原来只有一层时少四分之一（同日「星星够多了甚至有点多了」）
  const DEPTHS = [{ move: 0.04, part: 0.5, size: 0.8, light: 0.75 }, { move: 0.12, part: 0.32, size: 1, light: 1 }, { move: 0.28, part: 0.18, size: 1.3, light: 1 }];
  let layers = []; // 每层 { el, groups 轮流亮的两组, sparks 每颗在哪 }
  const DUST_SPAN = 1.34;
  const TINTS = ['188 212 255', '255 255 255', '255 226 168', '207 224 255', '255 208 176'];
  function initOrig() {
    dust = document.createElement('div');
    dust.className = 'dust';
    dust.setAttribute('aria-hidden', 'true');
    layers = DEPTHS.map((d) => {
      const el = Object.assign(document.createElement('div'), { className: 'dl' }), groups = [document.createElement('div'), document.createElement('div')];
      el.append(...groups);
      dust.append(el);
      return { ...d, el, groups, sparks: [] };
    });
    box.prepend(dust);
    nebula = O.createNebula(box);
    real = O.createReal(box, svg);
    scaleBar = document.createElement('div');
    scaleBar.className = 'map-scale';
    scaleBar.setAttribute('aria-hidden', 'true');
    scaleBar.innerHTML = '<i></i><span></span>';
    box.append(scaleBar);
    nebula.onTick = (now) => {
      if (g && !sysOn && !raf && skin === 'orig' && real.on) drawRealStars(now);
    };
    nebula.onLost = () => setFx(false, 'lost');
    real.onLost = () => redraw();
    if (g) nebula.setSeed(g.seed);
  }
  /** 背景小星：每层两组按种子各撒各的，轮流亮；每颗自己的快慢、亮法、明暗（同旧版 sprinkle） */
  function sprinkle() {
    if (!dust || !g) return;
    const n = Math.min(95, Math.round((BW * BH) / 6500));
    const key = `${n}/${dustMoves ? g.seed : ''}`;
    if (key === dustKey) return;
    dustKey = key;
    for (const [li, L] of layers.entries()) {
      L.sparks.length = 0;
      L.el.style.transform = '';
      [0x5eed, 0x51a7].forEach((seed0, gi) => {
        const m = Math.round(n * 0.75 * L.part), seed = seed0 + li * 0x9e37;
        let s = dustMoves ? seed ^ Math.imul(g.seed + 1, 2654435761) : seed;
        const rnd = () => {
          s = (s + 0x6d2b79f5) | 0;
          let t = Math.imul(s ^ (s >>> 15), 1 | s);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        const position = () => (dustMoves ? 50 + (rnd() - 0.5) * DUST_SPAN * 100 : rnd() * 100);
        let h = '';
        for (let i = 0; i < m; i++) {
          const [x, y, big, c, hh, tint, lo, d, t, sp, hr, kr] = [position(), position(), rnd() < 0.3, 0.75 + rnd() * 0.3, 4 + rnd() * 1.5, TINTS[Math.floor(rnd() * TINTS.length)], 0.12 + rnd() * 0.23, 6 + rnd() * 10, rnd(), rnd() < 0.5, rnd(), rnd()];
          if (dustMoves) L.sparks.push({ x: x / 100 - 0.5, y: y / 100 - 0.5, dx: 0, dy: 0, el: null });
          const hi = big ? 0.8 + hr * 0.2 : 0.5 + hr * 0.5;
          const k = kr < 0.3 ? 'tw-a' : kr < 0.6 ? 'tw-b' : kr < 0.85 ? 'tw-c' : 'tw-d';
          h += `<i${big && sp ? ' class="sp"' : ''} style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%;--c:${((big ? 1.3 : c) * L.size).toFixed(2)}px;--h:${((big ? 9 : hh) * L.size).toFixed(2)}px;--t:${tint};--lo:${(lo * L.light).toFixed(2)};--hi:${(hi * L.light).toFixed(2)};--k:${k};--d:${d.toFixed(1)}s;--dl:${(-t * d).toFixed(1)}s"></i>`;
        }
        L.groups[gi].innerHTML = h;
        if (dustMoves) for (let i = 0; i < m; i++) L.sparks[gi * m + i].el = L.groups[gi].children[i];
      });
    }
  }
  function moveDust(kRef) {
    for (const L of layers) {
      const z = Math.max(0.8, Math.pow(view.k / kRef, L.move));
      const x = -view.cx * view.k * L.move, y = view.cy * view.k * L.move;
      L.el.style.transform = `translate(${x}px,${y}px) scale(${z})`;
      const u = x / (BW * z), v = y / (BH * z);
      for (const s of L.sparks) {
        const dx = Math.round((s.x + u) / DUST_SPAN), dy = Math.round((s.y + v) / DUST_SPAN);
        if (dx === s.dx && dy === s.dy) continue;
        s.el.style.left = `${(50 + 100 * (s.x - dx * DUST_SPAN)).toFixed(2)}%`;
        s.el.style.top = `${(50 + 100 * (s.y - dy * DUST_SPAN)).toFixed(2)}%`;
        s.dx = dx;
        s.dy = dy;
      }
    }
  }
  // 比例尺（特效开着、星区里）：画布左下角一段横线 + 多少光年，长度取 0.5、1、2、3、5、10、20、50 光年里线长不短于 56 像素的最小一个
  let scaleAt = '';
  function drawScale(k) {
    if (!scaleBar) return;
    let key = '';
    let L = 0;
    if (k > 0 && skin === 'orig') {
      L = [0.5, 1, 2, 3, 5, 10, 20, 50].find((x) => x * k >= 56) ?? 50;
      key = `${L}|${(L * k).toFixed(0)}|${FX}|${FY + H}`;
    }
    if (key === scaleAt) return;
    scaleAt = key;
    scaleBar.hidden = !key;
    if (!key) return;
    scaleBar.style.left = `${FX + 24}px`;
    scaleBar.style.top = `${FY + H - 34}px`;
    scaleBar.firstChild.style.width = `${(L * k).toFixed(0)}px`;
    scaleBar.lastChild.textContent = `${L} ly`;
  }

  // 白纸那套夜里（月岩）：远处疏密不同的小星点代替星云，12 ly 圈里留静；钉在画布上不跟着挪（同样图 seed.mjs 夜里那段，随机数也一样）
  let pdAt = '';
  function paperDust() {
    const key = skin === 'paper' && night ? `${W}x${H}` : '';
    if (key === pdAt) return;
    pdAt = key;
    if (!key) {
      dustSvg.innerHTML = '';
      return;
    }
    let q = 25220033, h = '';
    const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647, lat = new Map();
    const val = (i, j) => {
      const k = `${i},${j}`;
      if (!lat.has(k)) lat.set(k, rnd());
      return lat.get(k);
    };
    const sm = (t) => t * t * (3 - 2 * t);
    const noise = (x, y) => {
      const i = Math.floor(x), j = Math.floor(y), u = sm(x - i), v = sm(y - j);
      return (val(i, j) * (1 - u) + val(i + 1, j) * u) * (1 - v) + (val(i, j + 1) * (1 - u) + val(i + 1, j + 1) * u) * v;
    };
    const fbm = (x, y) => noise(x, y) * 0.6 + noise(x * 2.1 + 7, y * 2.1 + 3) * 0.28 + noise(x * 4.3 + 1, y * 4.3 + 9) * 0.12;
    const calm = 12 * Math.max(0.5, (half() - 30) / 12), n = Math.round(26000 * (W * H) / (834 * 726));
    for (let i = 0; i < n; i++) {
      const x = 3 + rnd() * (W - 6), y = 3 + rnd() * (H - 6), far = Math.hypot(x - W / 2, y - H / 2) - calm, c = fbm(x / 105, y / 105);
      const d = Math.max(0, (c - 0.455) * 3.9) ** 1.7 * Math.min(1, Math.max(0, far + 26) / 95);
      if (rnd() > d + 0.0035) continue;
      const r = 0.4 + rnd() ** 5 * 0.75, t = rnd();
      h += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${r.toFixed(2)}" class="${t > 0.93 ? 'd1' : t > 0.6 ? 'd2' : t > 0.25 ? 'd3' : 'd4'}"/>`;
    }
    dustSvg.innerHTML = h;
  }

  let sizeAt = '';
  function measure() {
    const b = box.getBoundingClientRect(), c = host.getBoundingClientRect();
    BW = Math.max(1, b.width);
    BH = Math.max(1, b.height);
    W = Math.max(1, c.width);
    H = Math.max(1, c.height);
    FX = c.left - b.left;
    FY = c.top - b.top;
    svg.setAttribute('viewBox', `${f1(-FX)} ${f1(-FY)} ${f1(BW)} ${f1(BH)}`);
    paperDust();
    Object.assign(labels.style, { left: `${FX}px`, top: `${FY}px`, width: `${W}px`, height: `${H}px` });
    const size = `${BW}x${BH}`;
    if (skin === 'orig' && size !== sizeAt) {
      sizeAt = size;
      sprinkle();
      nebula.resize(BW, BH);
      real.resize(BW, BH);
    }
  }
  function measureLabels(list, bare = false) {
    for (const n of list) {
      n.w = n.lab.offsetWidth;
      n.h = n.lab.offsetHeight;
    }
    if (!bare) return;
    for (const n of list) n.lab.classList.add('bare');
    for (const n of list) {
      n.w0 = n.lab.offsetWidth;
      n.h0 = n.lab.offsetHeight;
    }
    for (const n of list) n.lab.classList.remove('bare');
  }

  // ---------- 星区 ----------
  function rank(n) {
    const s = n.s;
    if (s.index === 0) return 0;
    if (s.index === sel) return 1;
    if (rareOnly != null && s.rares.includes(rareOnly)) return 2;
    const k = starKind(s);
    if (k === 'O' || k === 'blueGiant') return 2;
    if (k === 'blackHole' || k === 'neutronStar' || k === 'whiteDwarf') return 3;
    if (s.rares.length) return 4;
    return 5;
  }
  /** 白纸那套全部那档写哪几颗：母星、选中的、点了的那种珍奇，再是最近的 O 星、蓝巨星、黑洞、中子星、白矮星（样图） */
  let special = new Map();
  const sortOrder = () => {
    order = nodes.slice();
    for (const n of order) n.rank = rank(n);
    const first = (s) => (s.index === 0 ? 0 : s.index === sel ? 1 : rareOnly != null && s.rares.includes(rareOnly) ? 2 : special.has(s.index) ? 3 : 4);
    bright = nodes.slice().sort((a, b) => first(a.s) - first(b.s) || (skin === 'paper' ? a.s.distance - b.s.distance : b.s.dysonLumino - a.s.dysonLumino));
  };
  // 名字后面挂哪几种珍奇：点了右栏某种就只挂那种；白纸那套最多三个（编号大的三种，同样图），特效那套全挂（同旧版）
  const icsOf = (s) => {
    const vs = rareOnly != null ? s.rares.filter((v) => v === rareOnly) : rareAll || s.index === sel ? s.rares : [];
    return skin === 'paper' && vs.length > 3 ? vs.slice(-3) : vs;
  };
  /** 名字和后面的珍奇图标重写一遍、量一遍；白纸那套全部那档写「O 星 36.0」这种 */
  function relabel() {
    const allTab = skin === 'paper' && tab === 'all';
    for (const n of nodes) {
      const s = n.s;
      const vs = icsOf(s);
      n.ics = vs.length;
      n.lab.classList.toggle('picked', s.index === sel);
      n.lab.classList.remove('bare');
      const name = allTab && special.has(s.index) && s.index !== sel && s.index ? `${special.get(s.index)} ${s.distance.toFixed(1)}` : starName(s);
      const mk = skin === 'orig' ? (v) => O.itemMark(RARE_ITEM[v]) : (v) => String(icon(rareItem(v), 18));
      n.lab.classList.toggle('sp', allTab && special.has(s.index));
      n.lab.innerHTML = `<b>${esc(name)}</b>${vs.length ? `<span class="ics${vs.length > 4 ? ' many' : ''}">${vs.map(mk).join('')}</span>` : ''}`;
    }
    measureLabels(nodes, true);
    sortOrder();
  }
  function buildGalaxy() {
    special = new Map();
    for (const [label, , pred] of SPECIAL) {
      const s = g.stars.slice(1).filter(pred).sort((a, b) => a.distance - b.distance)[0];
      if (s && !special.has(s.index)) special.set(s.index, label);
    }
    nodes = g.stars.map((s) => {
      const [wx, wy] = planeXY(s);
      return { s, wx, wy, r: skin === 'orig' ? O.dotR(s) : paperDotR(s, night), tone: skin === 'orig' ? O.starTone(s) : null, tw: twinkleOf(g.seed, s.index), sx: 0, sy: 0, rr: 0, fa: 0, faAt: '', lab: null, w: 0, h: 0, w0: 0, h0: 0, ics: 0, el: null, on: false, d: 0 };
    });
    if (conG !== g) {
      conG = g;
      cons = constellations(g.stars);
    }
    if (skin === 'orig') buildOrigGalaxy();
    else buildPaperGalaxy();
    conPaths = [...svg.querySelectorAll('.cons > path')].map((e) => ({ el: e, d: '', fa: '' }));
    const groups = svg.querySelector('.stars').children;
    nodes.forEach((n, i) => (n.el = groups[i]));
    labels.innerHTML = nodes.map((n) => `<div class="lab off${n.s.index ? '' : ' home'}" data-i="${n.s.index}"></div>`).join('');
    labels.classList.remove('no-rare');
    nodes.forEach((n, i) => (n.lab = labels.children[i]));
    relabel();
  }
  const titleOf = (n) => `<title>${esc(starName(n.s))} · ${esc(starKindName(n.s, 'zh'))}${n.s.index ? ` · ${ly(n.s.distance)}` : ''}</title>`;
  function buildOrigGalaxy() {
    const stars = nodes
      .map((n) => {
        const k = starKind(n.s);
        const c = n.tone.col;
        if (O.iconKind(k)) return `<g><circle class="glow" r="${f1(n.r * 1.85)}" fill="${k === 'blackHole' ? '#ff9a45' : c}"/>${O.starSvg(k, n.r, { tier: 0, shine: true })}${titleOf(n)}</g>`;
        const b = O.bean(n.r, c);
        const gi = O.GIANT_STAR[k];
        const spot = gi ? `<path d="${O.giantSpot(0)}" fill="${gi.s}" transform="scale(${f1(n.r / 10)})"/>` : '';
        return `<g><circle class="glow" r="${f1(n.r * 2.2 * Math.sqrt(n.tone.lum))}" fill="${c}"/>${b.replace('/><ellipse', `/>${spot}<ellipse`)}${titleOf(n)}</g>`;
      })
      .join('');
    svg.innerHTML =
      '<circle class="ring"/><circle class="ring"/><text class="ring-t">6 ly</text><text class="ring-t">12 ly</text>' +
      `<g class="cons">${cons.map(() => '<path class="con"/>').join('')}</g>` +
      `<circle class="glow" r="18" fill="${O.KIND_COLOR.G}"/><g class="stars">${stars}</g><circle class="home-ring"/><circle class="sel-ring"/>`;
    const c = svg.children;
    el = { rings: [[c[0], c[2], 6], [c[1], c[3], 12]], homeGlow: c[5], homeRing: svg.querySelector('.home-ring'), selRing: svg.querySelector('.sel-ring') };
    glowAt = '';
  }
  function paperStars(tiny) {
    return nodes.map((n, i) => `<g>${i === 0 ? homeStar(n.s) : paperStar(n.s, { night, tiny })}${titleOf(n)}</g>`).join('');
  }
  const homeStar = (s) => (s.type === 0 ? (night ? paperStar(s, { night, k: 1.3 }) : `<circle class="${`sk-${s.spectrName === 'A' ? 'F' : s.spectrName}`} pp-st" r="8" stroke-width="1.8"/>`) : paperStar(s, { night, k: 1.2 }));
  function buildPaperGalaxy() {
    tinyAt = tab === 'all';
    svg.innerHTML = '<g class="pp-rings"></g><path class="pp-axis"/><path class="pp-tick"/><g class="pp-tns"></g>'
      + `<g class="cons">${cons.map(() => '<path class="pp-con"/>').join('')}</g>`
      + `<g class="stars">${paperStars(tinyAt)}</g>`
      + '<circle class="pp-hr" r="14"/><circle class="pp-hr pp-sel" r="13"/>'
      + '<g class="pp-dimg"><path class="pp-dl"/><path class="pp-ar"/><path class="pp-ar"/><text class="pp-dt" text-anchor="middle"></text></g><g class="pp-rls"></g>';
    el = { rings: svg.querySelector('.pp-rings'), axis: svg.querySelector('.pp-axis'), tick: svg.querySelector('.pp-tick'), tns: svg.querySelector('.pp-tns'), homeRing: svg.querySelector('.pp-hr'), selRing: svg.querySelector('.pp-sel'), dimg: svg.querySelector('.pp-dimg'), rls: svg.querySelector('.pp-rls') };
  }
  const overlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const nearBox = (a, b) => a[0] < b[2] + 4 && b[0] < a[2] + 4 && a[1] < b[3] + 2 && b[1] < a[3] + 2;
  function segHits([x1, y1, x2, y2], [l, t, r, b]) {
    [l, t, r, b] = [l + 2, t + 2, r - 2, b - 2];
    let u0 = 0;
    let u1 = 1;
    const dx = x2 - x1;
    const dy = y2 - y1;
    for (const [p, q] of [[-dx, x1 - l], [dx, r - x1], [-dy, y1 - t], [dy, b - y1]]) {
      if (p === 0) {
        if (q < 0) return false;
      } else {
        const u = q / p;
        if (p < 0) u0 = Math.max(u0, u);
        else u1 = Math.min(u1, u);
        if (u0 > u1) return false;
      }
    }
    return true;
  }
  /** 特效那套：星区的样子跟着看得见的半径 R 渐变（同旧版 look） */
  function look(R) {
    const tiny = ramp(14.5, 20, R);
    return { tiny, glow: R <= 13 ? 0.2 - 0.13 * ramp(7, 13, R) : 0.07 * (1 - tiny), w6: 1 - ramp(8, 10, R), w12: 1 - ramp(16, 20, R) };
  }
  function drawRealStars(now) {
    if (!real.begin()) return;
    const t = now / 1000;
    for (const n of nodes) real.star(n.sx + FX, n.sy + FY, n.rr, starKind(n.s), n.tone.col, 1 - 0.5 * n.fa, n.tone.lum, still.matches ? 1 : twinkle(n.tw, t));
  }
  function drawGalaxy(ox, oy, k) {
    const off = Math.hypot(view.cx, view.cy);
    const local = off > 0;
    const beyond = (d, r) => (local ? Math.min(1, Math.max(0, (d - r) / Math.min(2, off))) : Number(d > r));
    const obstacles = [];
    const ringBoxes = [];
    let lim = Infinity; // 白纸那套：6、12 ly 那两档只写这么远以内的名字
    if (skin === 'orig') {
      const { tiny, glow, w6, w12 } = look(half() / k);
      const ga = glow.toFixed(3);
      if (ga !== glowAt) svg.style.setProperty('--glow', (glowAt = ga));
      const dim = tiny > 0 ? (1 - 0.45 * tiny).toFixed(3) : '';
      if (dim !== dimAt) dust.style.opacity = dimAt = dim;
      for (const [c, t, r] of el.rings) {
        const rr = r * k;
        const show = rr <= Math.max(W, H);
        c.style.display = show ? '' : 'none';
        c.setAttribute('cx', f1(ox));
        c.setAttribute('cy', f1(oy));
        c.setAttribute('r', f1(rr));
        const ty = oy - rr - 5;
        t.setAttribute('x', f1(ox));
        t.setAttribute('y', f1(ty));
        if (show && rr < Math.min(W, H)) { t.style.display = ''; ringBoxes.push([ox - 22, ty - 11, ox + 22, ty + 3, t]); }
        else t.style.display = 'none';
      }
      const kRef = fitView('12').k;
      const f0 = ds() * Math.pow(k / kRef, 0.3);
      for (const n of nodes) {
        n.sx = ox + n.wx * k;
        n.sy = oy - n.wy * k;
        const d = (n.d = local ? Math.hypot(n.wx - view.cx, n.wy - view.cy) : n.s.distance);
        const fa = (n.fa = n.s.index === sel ? 0 : Math.max(beyond(d, 6.5) * w6, beyond(d, 12.5) * w12));
        const base = O.iconKind(starKind(n.s)) ? Math.max(3.4, n.r * f0) : n.r * f0;
        const r = (n.rr = base * (1 - 0.45 * fa));
        const f = r / n.r;
        n.el.setAttribute('transform', `translate(${f1(n.sx)} ${f1(n.sy)})${Math.abs(f - 1) > 1e-4 ? ` scale(${f.toFixed(3)})` : ''}`);
        const fs = fa > 0 ? fa.toFixed(2) : '';
        if (fs !== n.faAt) n.el.style.setProperty('--fa', (n.faAt = fs) || null);
        if (fa < 0.5 && n.sx > -20 && n.sx < W + 20 && n.sy > -20 && n.sy < H + 20) obstacles.push([n.sx - r - 2, n.sy - r - 2, n.sx + r + 2, n.sy + r + 2, n]);
      }
      if (real.on) drawRealStars(performance.now());
    } else {
      const tiny = tab === 'all';
      if (tiny !== tinyAt) {
        tinyAt = tiny;
        svg.querySelector('.stars').innerHTML = paperStars(tiny);
        nodes.forEach((n, i) => (n.el = svg.querySelector('.stars').children[i]));
      }
      if (!tiny) lim = (tab === '6' ? 6 : 12) + 0.05;
      paperFrame(ox, oy, k, tiny, ringBoxes);
      const f = Math.min(1, 0.5 + 0.5 * ds()); // 星图小（手机）时星点缩小一点（样图 8）
      for (const n of nodes) {
        n.sx = ox + n.wx * k;
        n.sy = oy - n.wy * k;
        n.d = local ? Math.hypot(n.wx - view.cx, n.wy - view.cy) : n.s.distance;
        n.fa = 0;
        const r = (n.rr = (n.s.index === 0 ? 9 : tiny && n.s.type === 0 ? 4 : n.s.type === 4 ? 7 : n.r) * f);
        n.el.setAttribute('transform', `translate(${f1(n.sx)} ${f1(n.sy)})${f < 1 ? ` scale(${f.toFixed(3)})` : ''}`);
        if (n.sx > -20 && n.sx < W + 20 && n.sy > -20 && n.sy < H + 20) obstacles.push([n.sx - r - 2, n.sy - r - 2, n.sx + r + 2, n.sy + r + 2, n]);
      }
      for (const b of ringBoxes) obstacles.push(b);
    }
    const home = nodes[0];
    // 星座线：两头离星留一点空（白纸那套 9 像素，全部那档 5）
    const segs = [];
    cons.forEach(([i, j], e) => {
      const a = nodes[i];
      const b = nodes[j];
      const p = conPaths[e];
      let d = '';
      const dx = b.sx - a.sx;
      const dy = b.sy - a.sy;
      const len = Math.hypot(dx, dy);
      const tiny = skin === 'paper' && tab === 'all';
      const ga = skin === 'orig' ? a.rr + 3 : tiny ? 5 : 9;
      const gb = skin === 'orig' ? b.rr + 3 : tiny ? 5 : 9;
      const minLen = skin === 'orig' ? 4 : tiny ? 1 : 2;
      if (consOn && len - ga - gb >= minLen) {
        const [ux, uy] = [dx / len, dy / len];
        const s0 = [a.sx + ux * ga, a.sy + uy * ga, b.sx - ux * gb, b.sy - uy * gb];
        if (!(Math.max(s0[0], s0[2]) < -FX || Math.min(s0[0], s0[2]) > BW - FX || Math.max(s0[1], s0[3]) < -FY || Math.min(s0[1], s0[3]) > BH - FY)) {
          d = `M${f1(s0[0])} ${f1(s0[1])}L${f1(s0[2])} ${f1(s0[3])}`;
          if (Math.max(a.fa, b.fa) < 0.5) segs.push(s0);
        }
      }
      if (d !== p.d) p.el.setAttribute('d', (p.d = d));
      const fs = d && Math.max(a.fa, b.fa) > 0 ? Math.max(a.fa, b.fa).toFixed(2) : '';
      if (fs !== p.fa) p.el.style.setProperty('--fa', (p.fa = fs) || null);
    });
    if (skin === 'orig') {
      el.homeGlow.setAttribute('cx', f1(home.sx));
      el.homeGlow.setAttribute('cy', f1(home.sy));
      el.homeGlow.setAttribute('r', f1((home.rr * 15.3) / home.r));
      el.homeRing.setAttribute('r', f1(home.rr + 4.25));
    }
    el.homeRing.setAttribute('cx', f1(home.sx));
    el.homeRing.setAttribute('cy', f1(home.sy));
    const sn = nodes[sel];
    el.selRing.style.display = sel ? '' : 'none';
    el.selRing.setAttribute('cx', f1(sn.sx));
    el.selRing.setAttribute('cy', f1(sn.sy));
    if (skin === 'orig') el.selRing.setAttribute('r', f1(sn.rr + 5.1));
    else paperDim(home, sn, obstacles);
    // 名字：按先后试几个位置（离母星远的那边先，和星点齐、偏上、偏下），先找不压星座线的，没有再压着线放；
    // 带图标放不下就退成只有名字，再放不下才藏起来。一屏最多 MAX_NAMES 个（同旧版）。名字只写在画布里
    const placed = [];
    // 一屏最多几个名字：特效那套照旧 18 个；白纸那套画布小（手机）时按面积少写几个
    const maxNames = skin === 'orig' ? MAX_NAMES : Math.max(8, Math.round(MAX_NAMES * Math.min(1, Math.sqrt((W * H) / (864 * 732)))));
    const near2 = (n) => n.d - (local && n.on ? 2 : 0);
    if (tab !== 'all') order.sort((a, b) => a.rank - b.rank || near2(a) - near2(b));
    for (const n of tab === 'all' ? bright : order) {
      let spot = null;
      const s = n.s;
      const want = skin === 'orig'
        ? n.fa < (local && n.on ? 0.8 : 0.5)
        : s.index === 0 || s.index === sel || (rareOnly != null && s.rares.includes(rareOnly)) || (tab === 'all' ? special.has(s.index) : n.d <= lim);
      if (placed.length < maxNames && want && n.sx > -n.rr && n.sx < W + n.rr && n.sy > -n.rr && n.sy < H + n.rr) {
        const gap = n.rr + (s.index === sel || s.index === 0 ? 8 : 5);
        const [out, inn] = n.sx < ox - 1 ? ['left', 'right'] : ['right', 'left'];
        for (const [w, h, bare] of n.ics ? [[n.w, n.h, false], [n.w0, n.h0, true]] : [[n.w0, n.h0, false]]) {
          const mid = skin === 'orig' ? n.sy - 8 : n.sy - h / 2;
          const up = skin === 'orig' ? n.sy - h + 4 : n.sy - h - 2;
          const down = skin === 'orig' ? n.sy - 2 : n.sy + 2;
          const cand = [[out, mid], [inn, mid], [out, up], [out, down], [inn, up], [inn, down]].map(([side, y0]) => {
            const x0 = side === 'right' ? n.sx + gap : n.sx - gap - w;
            return { side, x: x0, y: y0, b: [x0, y0, x0 + w, y0 + h], bare };
          });
          const ok = cand.filter(({ b }) => b[0] >= 4 && b[2] <= W - 4 && b[1] >= 4 && b[3] <= H - 4 && !placed.some((p) => nearBox(p, b)) && !obstacles.some((o) => o[4] !== n && overlap(o, b)));
          spot = ok.find(({ b }) => !segs.some((sg) => segHits(sg, b))) ?? ok[0] ?? null;
          if (spot) break;
        }
      }
      const lab = n.lab;
      n.on = !!spot;
      if (!spot) {
        lab.classList.add('off');
        continue;
      }
      placed.push(spot.b);
      lab.classList.remove('off');
      lab.classList.toggle('bare', spot.bare);
      lab.classList.toggle('left', spot.side === 'left');
      lab.style.transform = `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px)`;
    }
    if (skin === 'orig') for (const rb of ringBoxes) rb[4].style.display = placed.some((p) => overlap(p, rb)) || obstacles.some((o) => overlap(o, rb)) ? 'none' : '';
  }
  /** 白纸那套每帧的圈、十字轴、刻度、圈上的「6 ly」（同样图 seed.mjs 的 galaxy） */
  function paperFrame(ox, oy, k, tiny, ringBoxes) {
    const rs = tiny ? [6, 12, 20, 30, 40] : Array.from({ length: 40 }, (_, i) => (i + 1) * 2).filter((r) => r * k < 0.72 * Math.max(W, H));
    el.rings.innerHTML = rs.map((r) => `<circle class="pp-ring${r === 6 || r === 12 ? ' main' : ''}" cx="${f1(ox)}" cy="${f1(oy)}" r="${f1(r * k)}"/>`).join('');
    el.axis.setAttribute('d', `M${f1(ox)} ${f1(-FY)}V${f1(BH - FY)}M${f1(-FX)} ${f1(oy)}H${f1(BW - FX)}`);
    let t = '', tn = '';
    if (!tiny) {
      for (let r = 1; r < 40; r++) for (const q of [1, -1]) {
        const h = r % 2 ? 3 : 6;
        if (r * k < W / 2) t += `M${f1(ox + q * r * k)} ${f1(oy - h)}v${h * 2}`;
        if (r * k < H / 2) t += `M${f1(ox - h)} ${f1(oy + q * r * k)}h${h * 2}`;
      }
      for (const r of [2, 4, 8, 10]) if (r * k < H / 2 - 16 && r * k > 18) tn += `<text class="pp-tn" x="${f1(ox - 12)}" y="${f1(oy + r * k + 4.5)}" text-anchor="end">${r}</text>`;
    }
    el.tick.setAttribute('d', t);
    el.tns.innerHTML = tn;
    let rl = '';
    for (const r of tiny ? [6, 12, 20, 30] : [6, 12]) {
      const y = oy - r * k;
      if (r * k < H / 2 - 10 && r * k > 24) {
        rl += `<rect class="pp-rlb" x="${f1(ox - 18)}" y="${f1(y - 9)}" width="36" height="18"/><text class="pp-rl" x="${f1(ox)}" y="${f1(y + 5.5)}" text-anchor="middle">${r}<tspan dx="2">ly</tspan></text>`;
        ringBoxes.push([ox - 18, y - 9, ox + 18, y + 9]);
      }
    }
    el.rls.innerHTML = rl;
  }
  /** 白纸那套：选中的星从母星拉一条尺寸线，中间写多远（样图） */
  function paperDim(home, sn, obstacles) {
    const dx = sn.sx - home.sx, dy = sn.sy - home.sy, d = Math.hypot(dx, dy);
    const show = sel && d > 90 && tab !== 'all';
    el.dimg.style.display = show ? '' : 'none';
    if (!show) return;
    const ux = dx / d, uy = dy / d, ax = home.sx + ux * 16, ay = home.sy + uy * 16, bx = sn.sx - ux * 13, by = sn.sy - uy * 13, gx = 34, mx = home.sx + dx * 0.54, my = home.sy + dy * 0.54;
    const [line, a1, a2, txt] = el.dimg.children;
    line.setAttribute('d', `M${f1(ax)} ${f1(ay)}L${f1(mx - ux * gx)} ${f1(my - uy * gx)}M${f1(mx + ux * gx)} ${f1(my + uy * gx)}L${f1(bx)} ${f1(by)}`);
    for (const [p, px, py, q] of [[a1, ax, ay, 1], [a2, bx, by, -1]]) {
      p.setAttribute('d', 'M0 0L9 2.6V-2.6Z');
      p.setAttribute('transform', `translate(${f1(px)} ${f1(py)}) rotate(${f1(Math.atan2(uy * q, ux * q) * 180 / Math.PI)})`);
    }
    const rot = ((Math.atan2(uy, ux) * 180 / Math.PI + 270) % 180) - 90;
    txt.setAttribute('transform', `translate(${f1(mx)} ${f1(my)}) rotate(${f1(rot)})`);
    txt.setAttribute('y', '6');
    txt.innerHTML = `${sn.s.distance.toFixed(1)}<tspan dx="3">ly</tspan>`;
    obstacles.push([mx - 30, my - 14, mx + 30, my + 14]);
  }

  // ---------- 星系里面 ----------
  function buildSystem() {
    const star = g.stars[sel];
    sys = systemOf(star);
    const key = `${g.seed}/${g.starCount}/${sel}`;
    if (key !== clockKey) {
      clockKey = key;
      clock = 0;
    }
    layoutSystem(sys, W, H, ds());
    sys.sunAt = '';
    const { roots, bodies } = sys;
    const k = starKind(star);
    let sun, bodyEls;
    if (skin === 'orig') {
      const c = O.KIND_COLOR[k];
      const halo = k === 'blackHole' ? '#ff9a45' : c;
      sun = `<circle r="34" fill="${halo}" opacity="0.14"/><circle r="${SUN_R[k] + 5}" fill="${halo}" opacity="0.25"/>${O.starSvg(k, SUN_R[k])}`;
      bodyEls = bodies.map((b) => `<g>${O.glyphSvg(b.p, b.r)}${O.bean(b.r, '', 'bean-edge')}<title>${esc(tn(b.p.theme))}</title></g>`);
    } else {
      sun = sunSvg(star, SUN_R[k], { night });
      bodyEls = bodies.map((b) => `<g class="pp-body">${bodySvg(b.p, b.r, { night })}<title>${esc(tn(b.p.theme))}</title></g>`);
    }
    svg.innerHTML = roots.map(() => '<circle class="orbit"/>').join('') + bodies.filter((b) => b.parent).map(() => '<circle class="orbit moon"/>').join('') + `<g class="sun">${sun}</g>` + bodyEls.join('');
    if (skin === 'paper') svg.insertAdjacentHTML('afterbegin', '<path class="pp-axis"/>');
    const els = svg.children;
    let i = skin === 'paper' ? 1 : 0;
    sys.axis = skin === 'paper' ? els[0] : null;
    for (const b of roots) b.ring = els[i++];
    for (const b of bodies) if (b.parent) b.ring = els[i++];
    sys.sun = els[i++];
    for (const b of bodies) {
      b.el = els[i++];
      b.lit = skin === 'paper' && night ? b.el.querySelector('path') : null;
      b.spot = -1;
      b.on = false;
      b.hidAt = -Infinity;
      b.at = '';
      b.ringAt = '';
    }
    labels.innerHTML = bodies
      .map((b) => {
        const p = b.p;
        if (skin === 'orig') {
          const tags = tagsOf(p).map((t) => `<i class="tg${t === '潮汐锁定' ? ' lock' : ''}">${esc(t)}</i>`);
          const rr = RARES.filter((v) => hasRare(p, v)).map((v) => O.itemMark(RARE_ITEM[v]));
          const row = tags.length || rr.length ? `<span class="tags">${tags.join('')}${rr.join('')}</span>` : '';
          return `<div class="lab orb fade"><b>${esc(tn(p.theme))}</b>${row}</div>`;
        }
        const tags = tagsOf(p).map((t) => `<i class="tg">${esc(t)}</i>`).join('');
        const its = itemsOf(p).map((n) => `<span class="it" title="${esc(n)}">${icon(n, 18)}</span>`).join('');
        return `<div class="lab orb fade${p.birth ? ' birth' : ''}"><b>${esc(tn(p.theme))}${p.birth ? '，出生在这' : ''}</b>${tags || its ? `<span class="tags">${tags}${its ? `<span class="its">${its}</span>` : ''}</span>` : ''}</div>`;
      })
      .join('') + (skin === 'paper' ? `<div class="lab sun-n"><b>${esc(starName(star))}</b></div>` : '');
    bodies.forEach((b, j) => (b.lab = labels.children[j]));
    sys.sunLab = skin === 'paper' ? labels.lastElementChild : null;
    labels.classList.toggle('no-rare', !rareAll);
    measureLabels(bodies);
    if (sys.sunLab) sys.sunW = sys.sunLab.offsetWidth;
  }
  function drawSystem(ox, oy, k, now, turning) {
    const u = sys.u;
    const km = Math.max(k, 1);
    const us = u.toFixed(3);
    for (const b of sys.order) {
      const a = (b.ang = b.a0 + b.spd * clock);
      const [cx, cy, R] = b.parent ? [b.parent.sx, b.parent.sy, b.orbit * km] : [ox, oy, b.orbit * k];
      b.sx = cx + Math.cos(a) * R;
      b.sy = cy - Math.sin(a) * R;
      const ring = `${f1(cx)} ${f1(cy)} ${f1(R)}`;
      if (ring !== b.ringAt) {
        b.ringAt = ring;
        b.ring.setAttribute('cx', f1(cx));
        b.ring.setAttribute('cy', f1(cy));
        b.ring.setAttribute('r', f1(R));
      }
      b.el.setAttribute('transform', `translate(${f1(b.sx)} ${f1(b.sy)}) scale(${us})`);
      if (b.lit) b.lit.setAttribute('transform', `rotate(${f1(Math.atan2(oy - b.sy, ox - b.sx) * 180 / Math.PI)})`);
    }
    if (sys.axis) sys.axis.setAttribute('d', `M${f1(ox)} ${f1(-FY)}V${f1(BH - FY)}M${f1(-FX)} ${f1(oy)}H${f1(BW - FX)}`); // 白纸那套星系里也有过恒星的十字轴（样图）
    const sunAt = `translate(${f1(ox)} ${f1(oy)}) scale(${(sys.sunK * u).toFixed(3)})`;
    if (sunAt !== sys.sunAt) sys.sun.setAttribute('transform', (sys.sunAt = sunAt));
    if (skin === 'orig' && real.begin()) {
      const sk = starKind(sys.star);
      real.sun(ox + FX, oy + FY, SUN_R[sk] * sys.sunK * u * 0.82, sk, O.starTone(sys.star).col);
      for (const b of sys.bodies) {
        const spin = b.p.tidalLock === '1:1' ? -b.ang : (b.p.reverseRotation ? -1 : 1) * clock * 0.3 + b.a0 * 5;
        real.planet(b.sx + FX, b.sy + FY, b.r * u, O.lookOf(b.p.theme), ox + FX, oy + FY, spin, !!b.p.laySide);
      }
    }
    const sunR = SUN_R[starKind(sys.star)] * sys.sunK * u;
    const sr = (SUN_R[starKind(sys.star)] + 7) * sys.sunK * u;
    const boxes = [[ox - sr, oy - sr, ox + sr, oy + sr]];
    if (sys.sunLab) {
      const sx = ox - sys.sunW / 2, sy = oy + sunR + 10;
      sys.sunLab.style.transform = `translate(${f1(sx)}px, ${f1(sy)}px)`;
      boxes.push([sx, sy, sx + sys.sunW, sy + 20]);
    }
    for (const b of sys.bodies) {
      const r = b.r * u + 2;
      boxes.push([b.sx - r, b.sy - r, b.sx + r, b.sy + r]);
    }
    const placed = [];
    const top = skin === 'orig' ? Math.min(60, H * 0.12) : 6;
    const hold = turning ? 400 : 0;
    for (const b of sys.bodies) {
      const { sx: px, sy: py, w, h } = b;
      const r = b.r * u;
      // 白纸那套先试名字放在星球正下面（样图），再右、左……；特效那套照旧：右、左、右下、左下、右上、左上
      const spots = [
        [px + r + 8, py - 11],
        [px - r - 8 - w, py - 11],
        [px + r + 6, py + r - 2],
        [px - r - 6 - w, py + r - 2],
        [px + r + 6, py - h - r + 10],
        [px - r - 6 - w, py - h - r + 10],
        ...(skin === 'paper' ? [[px - w / 2, py + r + 6], [px - w / 2, py - r - 6 - h]] : []),
      ];
      const pref = skin === 'paper' ? [6, 0, 1, 7, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5];
      const rect = (j) => [spots[j][0], spots[j][1], spots[j][0] + w, spots[j][1] + h];
      const free = (j) => {
        const bb = rect(j);
        return bb[0] >= 6 && bb[2] <= W - 6 && bb[1] >= top && bb[3] <= H - 6 && !placed.some((q) => overlap(q, bb)) && !boxes.some((q) => overlap(q, bb));
      };
      let j = b.spot >= 0 && free(b.spot) ? b.spot : pref.find((x) => x !== b.spot && free(x)) ?? -1;
      if (j >= 0 && !b.on && now - b.hidAt < hold) j = -1;
      if (j >= 0) {
        b.spot = j;
        placed.push(rect(j));
        if (!b.on) {
          b.on = true;
          b.lab.classList.remove('fade');
        }
      } else if (b.on) {
        b.on = false;
        b.hidAt = now;
        b.lab.classList.add('fade');
      }
      if (b.spot < 0) continue;
      b.lab.classList.toggle('left', b.spot % 2 === 1 && b.spot < 6);
      b.lab.classList.toggle('mid', b.spot >= 6);
      const at = `translate(${f1(spots[b.spot][0])}px, ${f1(spots[b.spot][1])}px)`;
      if (at !== b.at) b.lab.style.transform = b.at = at;
    }
  }

  function build() {
    if (!g) return;
    measure();
    if (sysOn) buildSystem();
    else {
      sys = null;
      buildGalaxy();
    }
  }
  function draw(now = performance.now()) {
    if (!g) return;
    const k = view.k;
    const t = tabOf();
    const near = sysOn || t !== 'all'; // 珍奇图标：看得远（全部那档）自动关、别的自动开（旧版是 10 ly 以内才开；样图 12 ly 那档开着）
    if (near !== nearShown) {
      nearShown = near;
      onRange(near);
    }
    if (t !== tab) {
      tab = t;
      onTab(t);
      if (skin === 'paper' && !sysOn) relabel();
    }
    const ox = W / 2 - view.cx * k;
    const oy = H / 2 + view.cy * k;
    if (skin === 'orig') {
      const kRef = fitView('12').k;
      // 星云画在整个星图层的正中：换算成那一点对着的星区坐标，和星点对得上
      nebula.setView(view.cx + (BW / 2 - FX - W / 2) / k, view.cy - (BH / 2 - FY - H / 2) / k, k, kRef, sysOn, now);
      if (dustMoves && !sysOn) moveDust(kRef);
    }
    if (sysOn) {
      if (dimAt && dust) dust.style.opacity = dimAt = '';
      drawSystem(ox, oy, k, now, last > 0);
    } else drawGalaxy(ox, oy, k);
    drawScale(sysOn ? 0 : k);
  }
  function crossfade(into, fx, fy) {
    if (still.matches || typeof box.animate !== 'function') return;
    const ghost = document.createElement('div');
    ghost.className = 'ghost';
    ghost.setAttribute('aria-hidden', 'true');
    for (const e of [svg, labels]) ghost.append(e.cloneNode(true));
    box.append(ghost);
    const o = `${f1(FX + Math.min(W, Math.max(0, fx)))}px ${f1(FY + Math.min(H, Math.max(0, fy)))}px`;
    const ease = 'cubic-bezier(0.22, 1, 0.36, 1)';
    const [out, inn] = into ? [1.6, 0.6] : [0.6, 1.6];
    ghost.style.transformOrigin = o;
    const gone = () => ghost.remove();
    ghost.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `scale(${out})` }], { duration: 200, easing: ease, fill: 'forwards' }).finished.then(gone, gone);
    svg.style.transformOrigin = o;
    labels.style.transformOrigin = `${f1(Math.min(W, Math.max(0, fx)))}px ${f1(Math.min(H, Math.max(0, fy)))}px`;
    for (const e of [svg, labels]) e.animate([{ opacity: 0, transform: `scale(${inn})` }, { opacity: 1, transform: 'none' }], { duration: 200, easing: ease });
  }
  function enterSystem(i) {
    const n = nodes[i];
    const [fx, fy] = n ? [n.sx, n.sy] : [W / 2, H / 2];
    const changed = i !== sel;
    if (!sysOn) backTo = { view: { ...(goal ?? view) }, preset };
    if (n) crossfade(true, fx, fy);
    sel = i;
    sysOn = true;
    tween = null;
    goal = null;
    push = 0;
    onSys(true);
    build();
    Object.assign(view, fitView('1'));
    preset = '1';
    redraw();
    if (changed) onSelect(i);
  }
  function exitSystem() {
    backTo = null;
    crossfade(false, W / 2, H / 2);
    sysOn = false;
    tween = null;
    goal = null;
    push = 0;
    onSys(false);
    build();
    const n = nodes[sel];
    Object.assign(view, { cx: n.wx, cy: n.wy, k: half() / R_OUT });
    preset = null;
    redraw();
  }
  function leave() {
    if (!sysOn) return false;
    const b = backTo;
    exitSystem();
    if (b?.preset) fit(b.preset);
    else if (b) {
      Object.assign(view, b.view);
      redraw();
    }
    return true;
  }
  function pickStar(px, py) {
    const by = (x, y) => nodes.reduce((a, n) => (Math.hypot(n.sx - x, n.sy - y) < Math.hypot(a.sx - x, a.sy - y) ? n : a));
    const n = by(px, py);
    return (Math.hypot(n.sx - px, n.sy - py) <= 40 ? n : by(W / 2, H / 2)).s.index;
  }
  function setMode(m) {
    if (m === '1') {
      if (sysOn) fit('1');
      else enterSystem(sel);
      return;
    }
    if (sysOn) exitSystem();
    if (m === '6') center6 = sel;
    animateTo(m);
  }
  function setGalaxy(galaxy, selected, keepView) {
    if (g?.seed !== galaxy.seed && nebula) {
      if (g && dustMoves && !still.matches) dust.animate?.([{ opacity: 0 }, {}], { duration: 240 });
      nebula.setSeed(galaxy.seed);
    }
    g = galaxy;
    for (const s of g.stars) s.rares ??= [];
    sel = selected;
    if (!keepView) center6 = sel;
    const m = sysOn ? '1' : (preset ?? tab);
    if (skin === 'orig') sprinkle();
    build();
    if (!keepView || preset) fit(m);
    else redraw();
    if (!keepView) pokeRings(2500);
  }
  function select(i, reveal) {
    const at6 = (preset ?? tab) === '6';
    if (i === sel) {
      if (!reveal || !at6) return redraw();
    } else {
      sel = i;
      if (sysOn) {
        build();
        fit('1');
        return;
      }
      relabel();
      el.selRing.classList.remove('pop');
      void el.selRing.getBBox?.();
      el.selRing.classList.add('pop');
    }
    if (reveal) {
      if (preset === '6' && tween) return setMode('6');
      const n = nodes[i];
      const sx = W / 2 + (n.wx - view.cx) * view.k;
      const sy = H / 2 - (n.wy - view.cy) * view.k;
      if (sx < 20 || sx > W - 20 || sy < 20 || sy > H - 20) return setMode(at6 ? '6' : 'all');
    }
    redraw();
  }
  function zoomAt(f, px, py, tau = FOLLOW_WHEEL) {
    tween = null;
    pokeRings();
    const [lo, hi] = kRange();
    const v = goal ?? view;
    const k0 = v.k;
    const k1 = Math.min(hi, Math.max(lo, k0 * f));
    if ((f > 1 && push < 0) || (f < 1 && push > 0)) push = 0;
    push += Math.log((k0 * f) / k1);
    if (!sysOn && push >= PUSH) return enterSystem(pickStar(px, py));
    if (sysOn && push <= -PUSH) {
      center6 = sel;
      return exitSystem();
    }
    if (k1 === k0) return;
    const wx = v.cx + (px - W / 2) / k0;
    const wy = v.cy - (py - H / 2) / k0;
    Object.assign(aim(tau), { k: k1, cx: wx - (px - W / 2) / k1, cy: wy + (py - H / 2) / k1 });
    preset = null;
    redraw();
  }
  function hit(px, py, target) {
    if (sysOn) return null;
    const lab = target?.closest?.('.lab');
    if (lab && !lab.classList.contains('off') && lab.dataset.i != null) return Number(lab.dataset.i);
    let best = null;
    let bd = Infinity;
    for (const n of nodes) {
      const d = Math.hypot(n.sx - px, n.sy - py);
      if (d < Math.max(n.rr + 6, 12) && d < bd) {
        best = n;
        bd = d;
      }
    }
    return best ? best.s.index : null;
  }
  // 拖动、双指缩放、点星（坐标都按画布算：特效开着时星图层比画布大）
  const ptrs = new Map();
  let drag = null;
  let pinch = null;
  const local = (e) => {
    const r = host.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  box.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const [x, y] = local(e);
    ptrs.set(e.pointerId, [x, y]);
    box.setPointerCapture?.(e.pointerId);
    if (ptrs.size === 1) drag = { x, y, cx: view.cx, cy: view.cy, moved: false, target: e.target };
    else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 };
      if (drag) drag.moved = true;
    }
  });
  box.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const [x, y] = local(e);
    ptrs.set(e.pointerId, [x, y]);
    if (pinch && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
      zoomAt(d / pinch.d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, FOLLOW_HAND);
      pinch.d = d;
      return;
    }
    if (!drag) return;
    if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < 4) return;
    if (!drag.moved) {
      tween = null;
      push = 0;
      [drag.cx, drag.cy] = [(goal ?? view).cx, (goal ?? view).cy];
    }
    drag.moved = true;
    pokeRings();
    box.classList.add('is-panning');
    const v = aim(FOLLOW_HAND);
    v.cx = drag.cx - (x - drag.x) / v.k;
    v.cy = drag.cy + (y - drag.y) / v.k;
    preset = null;
    redraw();
  });
  const end = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (pinch && ptrs.size < 2) {
      pinch = null;
      const [p] = [...ptrs.values()];
      if (p) drag = { x: p[0], y: p[1], cx: (goal ?? view).cx, cy: (goal ?? view).cy, moved: true, target: null };
    }
    if (ptrs.size) return;
    box.classList.remove('is-panning');
    if (drag && !drag.moved && e.type === 'pointerup') {
      const [x, y] = local(e);
      const i = hit(x, y, drag.target);
      if (i != null) onSelect(i);
    }
    drag = null;
  };
  box.addEventListener('pointerup', end);
  box.addEventListener('pointercancel', end);
  box.addEventListener('dblclick', (e) => {
    if (sysOn) return;
    const [x, y] = local(e);
    const i = hit(x, y, null);
    if (i == null) return;
    e.preventDefault();
    enterSystem(i);
  });
  // 鼠标在中间那个圆里时滚轮缩放，出了圆滚页面（用户 12/25）。圆最大到画布的高；星区、星系缩得比它小时跟着缩
  const zooming = wheelArea(box, (e) => {
    if (!g) return false;
    const [x, y] = local(e);
    if (Math.hypot(x - W / 2, y - H / 2) > half()) return false;
    let cx = 0, cy = 0, R = 0;
    if (sysOn) R = Math.max(60, ...(sys?.roots ?? []).map((b) => b.orbit + b.r));
    else {
      const xs = nodes.map((n) => n.wx), ys = nodes.map((n) => n.wy);
      cx = (Math.min(...xs) + Math.max(...xs)) / 2;
      cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      R = Math.max(...nodes.map((n) => Math.hypot(n.wx - cx, n.wy - cy)));
    }
    return Math.hypot(x - W / 2 - (cx - view.cx) * view.k, y - H / 2 + (cy - view.cy) * view.k) <= R * view.k + REACH;
  });
  box.addEventListener('wheel', (e) => {
    if (!zooming(e)) return;
    e.preventDefault();
    const [x, y] = local(e);
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * H : e.deltaY;
    zoomAt(Math.exp(-dy * 0.0015), x, y);
  }, { passive: false });
  box.addEventListener('keydown', (e) => {
    if (e.key === '+' || e.key === '=') zoomAt(1.25, W / 2, H / 2);
    else if (e.key === '-' || e.key === '_') zoomAt(0.8, W / 2, H / 2);
    else if (e.key === '0') fit();
    else return;
    e.preventDefault();
  });
  const refit = () => {
    if (!g) return;
    measure();
    layoutSystem(sys, W, H, ds());
    if (preset) fit(preset);
    else redraw();
  };
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(refit);
    ro.observe(host);
    ro.observe(box);
  }
  // 特效开着时星图层钉在窗口上，页面往下翻时画布跟着走：重新量画布在哪，星跟着画布
  addEventListener('scroll', () => {
    if (skin !== 'orig' || !g) return;
    measure();
    redraw();
  }, { passive: true });
  if (typeof IntersectionObserver === 'function')
    new IntersectionObserver((es) => {
      onScreen = es[es.length - 1].isIntersecting;
      wake();
    }).observe(host);
  document.addEventListener('visibilitychange', wake);
  still.addEventListener?.('change', wake);
  addEventListener('themechange', () => {
    night = document.documentElement.getAttribute('data-theme') === 'dark';
    if (g && skin === 'paper') {
      build();
      redraw();
    }
  });

  /** 打开页面自动开的（没手动选过）：第一次烘完星空量 4 帧，太慢就自动关（同旧版）；手动开的再慢也照样画 */
  function checkSpeed() {
    nebula.afterBake(() => {
      if (!nebula.mayAbort || skin !== 'orig') return; // 量之前已经手动选过了
      const ms = nebula.bench(4);
      if (nebula.slow || ms == null || ms > nebula.SLOW) setFx(false, 'auto');
      else nebula.onSlow = () => setFx(false, 'auto');
    });
  }
  /** 特效开关：开的时候第一次下 sky.js、建星云和写实的星；浏览器画不了（没有 WebGL2）就开不了，告诉页面。auto：打开页面自动开的 */
  let fxBusy = null;
  async function setFx(on, why = '', { auto = false } = {}) {
    if (on && !O) {
      fxBusy ??= import('./sky.js').then((m) => {
        O = m;
        initOrig();
      });
      try {
        await fxBusy;
      } catch {
        fxBusy = null; // 没下下来：再点还能试
      }
    }
    if (on && !nebula?.ok) {
      document.documentElement.classList.remove('sd-fx');
      onFx(false, O ? 'none' : 'net');
      return false;
    }
    if (on) nebula.mayAbort = auto;
    skin = on ? 'orig' : 'paper';
    box.classList.toggle('orig', on);
    box.classList.toggle('paper', !on);
    document.documentElement.classList.toggle('sd-fx', on);
    if (O) {
      nebula.setOn(on);
      dustMoves = on;
      real.setOn(on && real.ok);
      dust.hidden = !on;
      scaleAt = '';
      if (!on) scaleBar.hidden = true;
    }
    sizeAt = '';
    dustKey = '';
    if (g) {
      measure();
      build();
      redraw();
    }
    onFx(on, why);
    if (on && auto) checkSpeed();
    return on;
  }

  return {
    setGalaxy,
    select,
    setMode,
    leave,
    setFx,
    get fx() { return skin === 'orig'; },
    get inside() { return sysOn; },
    holdRings(on) { box.classList.toggle('rings-hold', on); },
    setCons(on) {
      if (on === consOn) return;
      consOn = on;
      if (g && !sysOn) redraw();
    },
    setRares(all, only) {
      if (all === rareAll && only === rareOnly) return;
      rareAll = all;
      rareOnly = only;
      if (g && !sysOn) {
        relabel();
        redraw();
      } else if (sys) {
        labels.classList.toggle('no-rare', !rareAll);
        measureLabels(sys.bodies);
        redraw();
      }
    },
    refresh: () => {
      build();
      redraw();
    },
    refit,
    zoomBy: (f) => zoomAt(f, W / 2, H / 2),
  };
}
