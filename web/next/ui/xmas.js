// 圣诞装饰（样式 xmas.css）：传送带当电线挂彩灯，机器、卡片顶上积雪，物流站戴圣诞帽，画布底下圣诞树、姜饼屋和探头的圣诞老人，
// 天上下雪，隔一阵一对驯鹿飘过去。底下就这三样，用户嫌多，别再往上堆。
// 只在 12 月到元旦有（ui/xmas-boot.js 定 <html data-xmas>），顶栏的「圣诞」按钮关掉就是旧版界面；这块用到才下。
// 都是盖在上面的一层：不接点击，图纸本身、复制的蓝图一个字不变。颜色走样式里的 --xm-…，换深浅色不重画。
// 灯只挂在空处（不压机器、物流站、别的灯），亮灭顺着带子走的方向一格格往前。
import { runPoints } from '../../src/drawing.js';
import { xmasOn } from './season.js';
import { hatArt } from './hat.js';
import { bowArt, deerArt, flakeArt, garlandArt, hollyArt, houseArt } from './xmas-art.js';

const F = (v) => Math.round(v * 100) / 100;
/** 固定种子的随机数：同一张图每次画出来的雪一样 */
const rng = (seed) => { let q = (seed * 48271 + 11) % 2147483647 || 7; for (let i = 0; i < 3; i++) q = (q * 16807) % 2147483647; return () => (q = (q * 16807) % 2147483647) / 2147483647; };

// ---------- 雪 ----------
/** 一串点连成顺滑的线（Catmull-Rom 转三次贝塞尔）。返回从第二个点起的路径，前面自己写 M 或 L */
function smooth(p) {
  let d = '';
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] ?? p[i], b = p[i], c = p[i + 1], e = p[i + 2] ?? c;
    d += `C${F(b[0] + (c[0] - a[0]) / 6)} ${F(b[1] + (c[1] - a[1]) / 6)} ${F(c[0] - (e[0] - b[0]) / 6)} ${F(c[1] - (e[1] - b[1]) / 6)} ${F(c[0])} ${F(c[1])}`;
  }
  return d;
}
/**
 * 一堆雪：从 x0 到 x1，贴着 base(x) 那条顶边。上沿鼓起 up，下沿一段平、一段挂下来（最长 drop）；u 是一格多大。
 * 两层：整块是影子色，上面盖一块短一点的白，挂下来的尖上就有一圈影子
 */
export function snowPath(x0, x1, { base = () => 0, up = 0.32, drop = 0.5, u = 1, seed = 1, over = 0.14 } = {}) {
  const r = rng(seed), a = x0 - over * u, b = x1 + over * u, w = b - a;
  const top = [], low = [], lite = [];
  // 上沿一鼓一鼓；两头鼓起来再收，不削成尖
  const n = Math.max(2, Math.round(w / (0.8 * u)));
  top.push([a + 0.14 * u, base(a + 0.14 * u) - up * u * 0.62]);
  for (let i = 1; i < n; i++) { const x = a + (w * (i + (r() - 0.5) * 0.4)) / n; top.push([x, base(x) - up * u * (i % 2 ? 0.86 + r() * 0.3 : 0.5 + r() * 0.24)]); }
  top.push([b - 0.14 * u, base(b - 0.14 * u) - up * u * 0.62]);
  // 下沿：短的贴着边，隔一个挂下来一截，长短不一
  const m = Math.max(4, 2 * Math.round(w / (0.92 * u)));
  low.push([b - 0.07 * u, base(b) + drop * u * 0.5]);
  lite.push([b - 0.08 * u, base(b) + drop * u * 0.26]);
  for (let i = m - 1; i > 0; i--) {
    const x = a + (w * (i + (r() - 0.5) * 0.25)) / m, d = i % 2 ? 0.1 * u * (0.6 + r() * 0.8) : drop * u * (0.5 + r() * 0.62);
    low.push([x, base(x) + d]);
    lite.push([x, base(x) + d * (i % 2 ? 0.3 : 0.6)]);
  }
  low.push([a + 0.07 * u, base(a) + drop * u * 0.5]);
  lite.push([a + 0.08 * u, base(a) + drop * u * 0.26]);
  const L = [a, base(a) + 0.02 * u], R = [b, base(b) + 0.02 * u];
  const ring = (under) => `M${F(L[0])} ${F(L[1])}${smooth([L, ...top, R])}${smooth([R, ...under, L])}Z`;
  return `<path class="xs" d="${ring(low)}"/><path class="xw" d="${ring(lite)}"/>`;
}
/** 卡片顶上的雪（HTML 里用，像素）：w 卡片宽。放进 position 不是 static 的盒子里 */
export const capSvg = (w, seed = 1, u = 13) => `<svg class="xm xm-cap" width="${w}" height="20" viewBox="0 -8 ${w} 20" aria-hidden="true">${snowPath(0, w, { u, seed, up: 0.36, drop: 0.56, over: 0.16 })}</svg>`;

// ---------- 灯 ----------
/** 一盏灯：挂在 (x, y)，往 (nx, ny) 那边垂；k 是顺着走的第几盏（颜色四种轮着，亮灭四拍轮着） */
function bulb(x, y, nx, ny, k, u) {
  const at = (s, t) => `${F(x + (nx * t - ny * s) * u)} ${F(y + (ny * t + nx * s) * u)}`;
  return [`M${at(0, 0)}L${at(0, 0.2)}`,
    `<path class="xb c${k % 4} p${(k + (k >> 2)) % 4}" d="M${at(-0.13, 0.22)}C${at(-0.31, 0.36)} ${at(-0.2, 0.62)} ${at(0, 0.78)}C${at(0.2, 0.62)} ${at(0.31, 0.36)} ${at(0.13, 0.22)}Z"/>`];
}
const wrap = (stems, bulbs, attr = '') => (bulbs.length ? `<g class="xm-run"${attr}><path class="xc" d="${stems.join('')}"/>${bulbs.join('')}</g>` : '');

/** 图纸上的带子挂灯：m 是 ui/sheet.js 的图纸模型 */
function beltLights(m) {
  const boxes = [
    ...m.machines.map((o) => [o.cx, o.cy, o.w / 2, o.h / 2]),
    ...m.others.map((o) => [o.cx, o.cy, o.w / 2, o.h / 2]),
    ...m.stations.map((o) => [o.x, o.y, 3.5, 3.5]),
    ...m.power.map((o) => [o.x, o.y, o.size / 2, o.size / 2]),
    ...m.devices.map((o) => [o.x, o.y, 1, 1]),
  ];
  // 按 8 格一桶存，找附近的东西不用翻整张图
  const grid = new Map(), cell = (x, y) => `${Math.floor(x / 8)},${Math.floor(y / 8)}`;
  for (const b of boxes) for (let i = Math.floor((b[0] - b[2] - 1) / 8); i <= Math.floor((b[0] + b[2] + 1) / 8); i++) for (let j = Math.floor((b[1] - b[3] - 1) / 8); j <= Math.floor((b[1] + b[3] + 1) / 8); j++) { const k = `${i},${j}`; (grid.get(k) ?? grid.set(k, []).get(k)).push(b); }
  const blocked = (x, y) => (grid.get(cell(x, y)) ?? []).some(([cx, cy, hw, hh]) => Math.abs(x - cx) < hw + 0.3 && Math.abs(y - cy) < hh + 0.3);
  const total = m.routes.reduce((n, r) => n + r.cells.length, 0);
  const gap = Math.max(3, Math.ceil(total / 900)); // 隔两格一盏；带子特别多的大图再疏一点，灯最多几百盏
  const taken = new Set();
  let out = '';
  for (const fl of m.floors) for (const run of fl.runs) {
    const pts = runPoints(run);
    const stems = [], bulbs = [];
    let k = 0, wait = 1;
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.9 || --wait > 0) continue;
      const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
      // 两边轮着挂，这边有东西就换另一边，两边都没空就到下一格再试
      for (const s of k % 2 ? [1, -1] : [-1, 1]) {
        const nx = -uy * s, ny = ux * s, key = `${F(x + nx * 0.5)},${F(y + ny * 0.5)}`;
        if (taken.has(key) || blocked(x + nx * 0.55, y + ny * 0.55)) continue;
        taken.add(key);
        const [st, bl] = bulb(x, y, nx, ny, k++, 1);
        stems.push(st);
        bulbs.push(bl);
        wait = gap;
        break;
      }
    }
    out += wrap(stems, bulbs, ` data-item="${run.itemId}" data-z="${fl.z}"`);
  }
  return out;
}

/**
 * 页面上别的线（生成器的工序图、计算器的原理图）挂灯：svg 里 sel 选中的那些路径，隔 step 像素一盏，避开 avoid 里的框（svg 自己的坐标 [x, y, 宽, 高]）。
 * 灯接在线后面、同一个坐标系里
 */
export function hangLights(svg, sel, avoid = [], { step = 23, u = 15 } = {}) {
  if (!svg) return;
  svg.querySelector('.xm-lights')?.remove();
  const lines = [...svg.querySelectorAll(sel)], put = [];
  let out = '';
  for (const ln of lines) {
    const L = ln.getTotalLength(), stems = [], bulbs = [];
    let k = put.length;
    for (let s = Math.min(step * 0.6, L / 2); s < L - 5; s += step) {
      const p = ln.getPointAtLength(s), q = ln.getPointAtLength(Math.min(L, s + 1)), o = ln.getPointAtLength(Math.max(0, s - 1));
      const len = Math.hypot(q.x - o.x, q.y - o.y) || 1, ux = (q.x - o.x) / len, uy = (q.y - o.y) / len;
      if (Math.abs(ux) > 0.02 && Math.abs(uy) > 0.02) continue; // 正好在拐角上
      if (put.some(([x, y]) => Math.hypot(x - p.x, y - p.y) < step * 0.62)) continue;
      const side = (k % 2 ? [1, -1] : [-1, 1]).find((v) => { const x = p.x - uy * v * u * 0.55, y = p.y + ux * v * u * 0.55; return !avoid.some(([bx, by, bw, bh]) => x > bx - 5 && x < bx + bw + 5 && y > by - 5 && y < by + bh + 5); });
      if (!side) continue;
      put.push([p.x, p.y]);
      const [st, bl] = bulb(p.x, p.y, -uy * side, ux * side, k++, u);
      stems.push(st);
      bulbs.push(bl);
    }
    out += wrap(stems, bulbs);
  }
  if (!out) return;
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('class', 'xm xm-lights px');
  g.innerHTML = out;
  (lines[0].parentNode ?? svg).append(g);
}

// ---------- 帽子、树、礼物、圣诞老人 ----------
/** 物流站的帽子：斜扣在右上角；那一角的线号比左上角多时扣左边（线号尽量不盖住） */
const underHat = (st, q, [x, y]) => { const dx = (x - st.x) * q; return dx > 0.3 && dx < 5 && y > st.y - 5.6 && y < st.y - 0.9; };
const hatSide = (st, ends) => { const n = (q) => ends.filter((e) => underHat(st, q, e.cell)).length; return n(1) > n(-1) ? -1 : 1; };
const stationHat = (st, ends) => {
  const q = hatSide(st, ends);
  return `<g transform="translate(${F(st.x + 0.95 * q)} ${F(st.y - 5.5)}) scale(${q} 1) rotate(17) scale(.042)">${hatArt()}</g>`;
};

const star = (cx, cy, R, k = 0.45) => {
  const p = (i, r) => { const a = -Math.PI / 2 + (i * Math.PI) / 5; return `${F(cx + r * Math.cos(a))} ${F(cy + r * Math.sin(a))}`; };
  let d = '', dark = '';
  for (let i = 0; i < 10; i++) d += `${i ? 'L' : 'M'}${p(i, i % 2 ? R * k : R)}`;
  for (let i = 0; i < 10; i += 2) dark += `M${F(cx)} ${F(cy)}L${p(i, R)}L${p(i + 1, R * k)}Z`;
  return `<path class="y o" d="${d}Z"/><path class="y2" d="${dark}"/>`;
};
/** 礼物盒：左下角 (x, y)，w × h；盒子 c、丝带 r 是样式里的类名（r 红 g 绿 y 金 b 蓝 v 紫 w 白） */
const gift = (x, y, w, h, c, r) => {
  const lid = h * 0.24, rw = w * 0.17, cx = x + w / 2, t = y - h, b = w * 0.2;
  return `<path class="${c} o" d="M${F(x)} ${F(t + lid)}h${F(w)}V${F(y)}h${F(-w)}Z"/><path class="k" d="M${F(x + w * 0.72)} ${F(t + lid)}h${F(w * 0.28)}V${F(y)}h${F(-w * 0.28)}ZM${F(x)} ${F(t + lid)}h${F(w)}v${F(h * 0.07)}h${F(-w)}Z"/>`
    + `<path class="${c} o" d="M${F(x - w * 0.05)} ${F(t)}h${F(w * 1.1)}v${F(lid)}h${F(-w * 1.1)}Z"/><path class="${r}" d="M${F(cx - rw / 2)} ${F(t)}h${F(rw)}V${F(y)}h${F(-rw)}Z"/>`
    + `<path class="${r} o" d="M${F(cx)} ${F(t)}C${F(cx - b * 0.6)} ${F(t - b * 1.7)} ${F(cx - b * 2.2)} ${F(t - b * 1.3)} ${F(cx - b * 1.7)} ${F(t - b * 0.3)}C${F(cx - b * 1.5)} ${F(t)} ${F(cx - b * 0.6)} ${F(t)} ${F(cx)} ${F(t)}C${F(cx + b * 0.6)} ${F(t - b * 1.7)} ${F(cx + b * 2.2)} ${F(t - b * 1.3)} ${F(cx + b * 1.7)} ${F(t - b * 0.3)}C${F(cx + b * 1.5)} ${F(t)} ${F(cx + b * 0.6)} ${F(t)} ${F(cx)} ${F(t)}Z"/>`
    + `<circle class="${r} o" cx="${F(cx)}" cy="${F(t - b * 0.15)}" r="${F(b * 0.38)}"/>`;
};

/** 圣诞树和礼物：244 × 240，地面在 y = 236，树干中线 x = 122。礼物的颜色是六种矩阵的 */
export function treeArt() {
  const X = 122, tiers = [[142, 212, 90, 6], [100, 170, 73, 5], [62, 126, 55, 4], [28, 82, 36, 3]];
  let s = `<path class="t o" d="M${X - 11} 204h22v32h-22Z"/><path class="k" d="M${X + 3} 204h8v32h-8Z"/>`;
  const edge = (hw, yb, n, from, to) => { // 底边一瓣一瓣的，从 from 到 to（-1…1）
    let d = '';
    const step = (2 * hw) / n, dir = Math.sign(to - from), cnt = Math.round((Math.abs(to - from) * n) / 2);
    for (let i = 0; i < cnt; i++) d += `q${F((dir * step) / 2)} ${F(hw * 0.17)} ${F(dir * step)} 0`;
    return d;
  };
  tiers.forEach(([ya, yb, hw, n], i) => {
    const h = yb - ya, slope = (q) => `C${F(X + q * hw * 0.2)} ${F(ya + h * 0.42)} ${F(X + q * hw * 0.55)} ${F(yb - h * 0.2)} ${F(X + q * hw)} ${F(yb)}`;
    const back = (q) => `C${F(X + q * hw * 0.55)} ${F(yb - h * 0.2)} ${F(X + q * hw * 0.2)} ${F(ya + h * 0.42)} ${X} ${ya}`;
    s += `<path class="g o" d="M${X} ${ya}${slope(1)}${edge(hw, yb, n, 1, -1)}${back(-1)}Z"/>`;
    s += `<path class="g2" d="M${X} ${ya}${slope(1)}${n % 2 ? `${edge(hw, yb, n, 1, 1 / n)}L${F(X + hw / n)} ${F(yb)}Q${X} ${F(yb + hw * 0.1)} ${X} ${F(yb + hw * 0.085)}` : edge(hw, yb, n, 1, 0)}Z"/>`;
    // 两肩的雪：贴着斜边，里面那道边一鼓一鼓
    for (const q of [-1, 1]) {
      const px = (t) => X + q * hw * t, py = (t) => ya + h * (t < 0.55 ? 0.42 + t * 0.62 : 0.76 + (t - 0.55) * 0.535);
      s += `<path class="w" d="M${F(px(1.01))} ${F(yb + 1)}C${F(px(0.72))} ${F(yb - h * 0.13)} ${F(px(0.52))} ${F(yb - h * 0.23)} ${F(px(0.36))} ${F(yb - h * 0.42)}C${F(px(0.36))} ${F(yb - h * 0.2)} ${F(px(0.42))} ${F(yb - h * 0.13)} ${F(px(0.52))} ${F(yb - h * 0.16)}C${F(px(0.54))} ${F(yb - h * 0.02)} ${F(px(0.66))} ${F(yb + h * 0.01)} ${F(px(0.72))} ${F(yb - h * 0.07)}C${F(px(0.78))} ${F(yb + h * 0.05)} ${F(px(0.9))} ${F(yb + h * 0.07)} ${F(px(1.01))} ${F(yb + 1)}Z"/>`;
    }
    // 金线垂一道弧，上面挂球
    if (i < 3) {
      const w = hw * 0.62, y = yb - h * 0.3, sag = hw * 0.26;
      s += `<path class="yl" d="M${F(X - w * 0.62)} ${F(y)}Q${X} ${F(y + sag * 2)} ${F(X + w * 0.62)} ${F(y)}"/>`;
    }
  });
  [[122, 60, 4.6, 'r'], [105, 74, 4, 'b'], [140, 75, 4, 'y'], [122, 106, 5, 'v'], [96, 118, 4.6, 'y'], [149, 117, 4.6, 'r'], [122, 150, 5.4, 'w'], [90, 160, 5, 'r'], [155, 160, 5, 'b'], [122, 196, 5.6, 'r'], [84, 199, 5.2, 'b'], [160, 200, 5.2, 'y'], [58, 208, 4.6, 'v'], [186, 208, 4.6, 'w']]
    .forEach(([x, y, r, c], i) => { s += `<g class="xt p${i % 4}"><circle class="${c} o" cx="${x}" cy="${y}" r="${r}"/><circle class="hi" cx="${x - r * 0.32}" cy="${y - r * 0.34}" r="${F(r * 0.28)}"/></g>`; });
  s += star(X, 24, 20);
  s += gift(8, 236, 42, 36, 'b', 'w') + gift(56, 236, 34, 26, 'r', 'y') + gift(150, 236, 30, 40, 'v', 'y') + gift(184, 236, 46, 32, 'g', 'r') + gift(26, 199, 25, 20, 'y', 'r');
  return s;
}

/** 探头的圣诞老人：宽 170，两只手搭在 y = 120 那道边上，帽顶到 y = -18，边以下看不见身子 */
export const santaHead = () => '<path class="sk o" d="M42 48C40 88 58 110 85 110C112 110 130 88 128 48Z"/>'
  + '<circle class="ck" cx="59" cy="88" r="7.500"/><circle class="ck" cx="111" cy="88" r="7.500"/>'
  + '<g class="xe"><ellipse class="ey" cx="71" cy="78" rx="3.600" ry="4.800"/><ellipse class="ey" cx="99" cy="78" rx="3.600" ry="4.800"/><circle class="hi" cx="72.300" cy="76.200" r="1.300"/><circle class="hi" cx="100.300" cy="76.200" r="1.300"/></g><path class="el" d="M66 79q5 4 10 0M94 79q5 4 10 0"/>'
  + '<path class="w o" d="M59 71C62 64 71 63 77 67C73 69 65 69 59 71ZM111 71C108 64 99 63 93 67C97 69 105 69 111 71Z"/>'
  + '<path class="w o" d="M41 50C45 62 45 80 53 91C60 98 72 96 85 101C98 96 110 98 117 91C125 80 125 62 129 50C141 68 143 98 133 115C135 125 128 138 122 140H48C42 138 35 125 37 115C27 98 29 68 41 50Z"/>'
  + '<path class="s" d="M37 112C43 118 51 118 56 113C62 120 76 121 83 115C90 121 104 120 111 113C117 118 127 118 133 112C136 124 128 138 122 140H48C42 138 34 124 37 112Z"/>'
  + '<path class="s" d="M85 98C78 92 66 94 60 102C68 110 80 110 85 103C90 110 102 110 110 102C104 94 92 92 85 98Z"/><path class="w o" d="M85 94C78 88 66 90 60 98C68 105 80 105 85 98C90 105 102 105 110 98C104 90 92 88 85 94Z"/>'
  + '<ellipse class="ns o" cx="85" cy="89" rx="8" ry="6.500"/><circle class="hi" cx="82" cy="86.500" r="1.800"/>'
  + '<g transform="translate(34 -23) scale(1.12)"><path class="r o" d="M10 60C8 32 24 8 50 6C74 4 91 20 97 44C89 35 82 33 76 34C80 42 82 51 81 60Z"/><path class="r2" d="M76 34C68 25 57 24 47 30C59 29 69 36 74 46C76 51 77 56 77 60H81C82 51 80 42 76 34Z"/><path class="r2" d="M10 60C9 46 14 33 22 23C19 36 18 48 20 60Z"/>'
  + '<path class="w o" d="M10 54C16 49 23 50 27 53C32 48 41 48 46 52C51 48 60 48 64 52C70 49 78 50 82 55C90 58 91 70 83 73C77 78 69 77 65 74C60 78 51 78 46 74C41 78 32 78 27 74C22 78 14 77 10 73C1 70 1 57 10 54Z"/><path class="s" d="M4 66C8 73 16 74 22 71C30 75 38 75 46 71C53 75 61 75 67 71C74 74 83 73 87 65C89 69 87 72 83 73C77 78 69 77 65 74C60 78 51 78 46 74C41 78 32 78 27 74C22 78 14 77 10 73C6 71.500 4 69 4 66Z"/>'
  + '<circle class="w o" cx="97" cy="50" r="9.500"/><path class="s" d="M89 54A9.500 9.500 0 0 0 106 53A10.500 10.500 0 0 1 89 54Z"/></g>';
export const santaHands = () => [22, 148].map((x) => `<g transform="translate(${x} 120) scale(${x < 85 ? 1 : -1} 1)"><path class="g o" d="M-14 -6C-14 -15 -7 -17 0 -17C8 -17 13 -14 14 -8C20 -9 23 -4 21 1C19 5 15 6 13 5C12 12 7 15 0 15C-8 15 -13 11 -14 -6Z"/><path class="g2" d="M-14 -2C-13 11 -8 15 0 15C7 15 12 12 13 5C8 9 -8 10 -14 -2Z"/><path class="gl" d="M-5 4V10M3 4V10"/></g>`).join('');

/** 画布底边那一溜积雪：w 像素宽，lift 是地面以下再填几像素 */
const driftSvg = (w, lift = 0) => { const r = rng(9), top = [[0, 9]]; for (let x = 40; x < w; x += 46 + r() * 60) top.push([x, 3 + r() * 9]); top.push([w, 7]); return `<svg class="xm-drift" width="${w}" height="${16 + lift}" viewBox="0 0 ${w} ${16 + lift}"><path class="w" d="M0 ${16 + lift}V9${smooth(top)}V${16 + lift}Z"/><path class="wl" d="M0 9${smooth(top)}"/></svg>`; };

// ---------- 装上去 ----------
/** 图纸上的装饰（盖在整张图上面）：雪、灯、帽子。badge(e) 画一个线号（ui/sheet.js 的 bulletSvg）：雪和帽子压着的线号在上面再画一遍，照样看得清。不是圣诞季时是空的 */
export function sheetXmas(m, badge, season = xmasOn()) {
  if (!season) return '';
  const box = (o, i) => snowPath(o.cx - o.w / 2, o.cx + o.w / 2, {
    seed: i + 3,
    // 原油精炼厂圆的那头朝上：雪顺着圆顶落
    base: o.kind === 'refinery' && o.h > o.w && o.round === 'top' ? (x) => { const R = o.w / 2, d = Math.min(R, Math.abs(x - o.cx)); return o.cy - o.h / 2 + (R - Math.sqrt(R * R - d * d)) * 0.8; } : () => o.cy - o.h / 2,
  });
  const snow = m.machines.map(box).join('') + m.others.filter((o) => o.w > 1.6).map((o, i) => box(o, i + 500)).join('')
    // 物流站是切角的：雪从左边的切角爬到右边
    + m.stations.map((st, i) => snowPath(st.x - 3.3, st.x + 3.3, { seed: i + 900, up: 0.46, drop: 0.66, base: (x) => st.y - 3.4 + Math.max(0, Math.abs(x - st.x) - 2.6) * 0.95 })).join('');
  const tops = [...m.machines, ...m.others].map((o) => [o.cx, o.cy - o.h / 2, o.w / 2]).concat(m.stations.map((st) => [st.x, st.y - 3.5, 3.5]));
  const hats = m.stations.map((st) => [st, hatSide(st, m.ends)]), seen = new Set();
  const nums = m.ends.filter(({ cell }) => {
    const [x, y] = cell, key = cell.join();
    if (seen.has(key)) return false;
    seen.add(key);
    return tops.some(([cx, top, hw]) => Math.abs(x - cx) < hw + 0.6 && y > top - 0.95 && y < top + 1.3) || hats.some(([st, q]) => underHat(st, q, cell));
  }).map(badge).join('');
  return `<g class="xm xm-sheet" pointer-events="none"><g class="xm-snow">${snow}</g><g class="xm-lights">${beltLights(m)}</g><g class="xm-hats">${m.stations.map((st) => stationHat(st, m.ends)).join('')}</g><g class="xm-nums">${nums}</g></g>`;
}

/** 装一样东西进 host：cls 类名，画框 w × h */
const piece = (host, cls, art, w, h) => {
  host.insertAdjacentHTML('beforeend', `<svg class="xm ${cls}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${art}</svg>`);
  return host.lastElementChild;
};

/**
 * 画布底下的树、礼物和圣诞老人；house：再加一座姜饼屋，站在树和老人中间，太挤就不放。装在 host 里（position 不是 static），地面贴着 area（画布，host 里的一块）的底边。
 * place(rects)：rects 是不能压的框（相对 area 的 [左, 上, 右, 下]）。从大到小、从最想放的位置起一个个试，放得下多大就多大，太挤就不放。
 * lift：地面往上抬几像素（画布贴着窗口底边时，老人搭在边上的手要露出来）
 */
export function createScene(host, area = host, { lift = 0, house = false } = {}) {
  const el = document.createElement('div');
  el.className = 'xm xm-scene';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<div class="xm-ground"></div><svg class="xm-tree" viewBox="0 0 244 240">${treeArt()}</svg><div class="xm-santa"><svg class="xm-shead" viewBox="0 -18 170 138">${santaHead()}</svg><svg class="xm-shands" viewBox="0 -18 170 156">${santaHands()}</svg></div>`;
  host.append(el);
  const [ground, tree, santa] = el.children;
  const home = house && piece(el, 'xm-extra', houseArt(), 172, 152);
  let gw = 0;
  /** hi 到 lo 是高，ratio 宽比高，xs 是中线在宽的几成（或给函数：宽 → 左边） */
  const spot = (hi, lo, ratio, xs, rects, W, H) => {
    for (let h = hi; h >= lo; h -= 6) for (const at of xs) {
      const w = h * ratio, x = Math.max(10, Math.min(W - w - 10, typeof at === 'function' ? at(w) : W * at - w / 2));
      if (!rects.some(([l, t, r, b]) => x + w > l - 6 && x < r + 6 && H - h < b + 3 && H > t)) return { x, w, h };
    }
    return null;
  };
  const set = (node, p) => { node.style.display = p ? '' : 'none'; if (p) { node.style.left = `${F(p.x)}px`; node.style.width = `${F(p.w)}px`; node.style.height = `${F(p.h)}px`; } };
  return {
    el,
    place(rects, show = true) {
      const W = area.offsetWidth, H = area.offsetHeight - lift;
      el.hidden = !show || !W;
      if (el.hidden) return;
      el.style.left = `${area === host ? 0 : area.offsetLeft}px`;
      el.style.top = `${(area === host ? 0 : area.offsetTop) + H}px`;
      el.style.width = `${W}px`;
      if (gw !== W) { gw = W; ground.innerHTML = driftSvg(W, lift); }
      ground.hidden = rects.some(([, t, , b]) => b > H - 14 && t < H); // 图贴着底边：不铺雪，免得盖住刻度
      const t = spot(Math.min(204, H * 0.4), 58, 244 / 240, [() => 14, (w) => W - w - 14, 0.3, 0.6], rects, W, H - 3);
      set(tree, t);
      // 老人在树的另一头
      const far = [0.68, 0.76, 0.6, 0.84, 0.5, 0.9], xs = t && t.x + t.w / 2 > W / 2 ? far.map((v) => 0.92 - v) : far;
      const all = [...rects], take = (p) => { if (p) all.push([p.x - 8, H - p.h, p.x + p.w + 8, H]); return p; };
      take(t);
      const s = take(spot(Math.min(112, H * 0.26), 52, 170 / 138, xs, all, W, H));
      set(santa, s);
      if (!home) return;
      const mid = t && s ? (t.x + t.w / 2 + s.x + s.w / 2) / 2 / W : 0.5, gap = t && s ? Math.abs(t.x + t.w / 2 - s.x - s.w / 2) / W : 0.4;
      const p = spot(Math.min(104, H * 0.3), 54, 172 / 152, [...[0, -0.1, 0.1, -0.2, 0.17, -0.32, 0.31].map((v) => mid + v * gap), 0.94, 0.06, 0.88, 0.12], all, W, H);
      set(home, p);
      if (p) home.style.bottom = `${F(3 - p.h * (4 / 152))}px`; // 地面在图样的 148，下面还有 4
    },
  };
}

/** 松枝挂饰：贴着 host 的上边挂一条，宽变了重画。place(show, from)：from 是左边空多少（那里有字） */
export function createGarland(host) {
  const el = piece(host, 'xm-garland', '', 10, 34);
  let was = '';
  return (show, from = 0) => {
    const w = host.offsetWidth, key = `${w},${from}`;
    el.toggleAttribute('hidden', !show || !w);
    if (el.hasAttribute('hidden') || key === was) return;
    was = key;
    el.setAttribute('viewBox', `0 0 ${w} 34`);
    el.setAttribute('width', w);
    el.innerHTML = garlandArt(w, { from, span: w < 500 ? 96 : 144 });
  };
}

/** 栏线和读数那道线交叉的地方一枝冬青。shell 是 .nx-shell */
export const corners = (shell) => { for (const at of ['l', 'r']) piece(shell, `xm-holly ${at}`, hollyArt(), 44, 30); };
/** 工序图里成品那张卡片的蝴蝶结 */
export const goalBow = (card) => piece(card, 'xm-goalbow', bowArt(), 40, 35);

/** 下雪的三层，由远到近：一块砖的宽、高，圆点几颗、多大，雪花几片、多大。砖的大小都不同，看不出是一块块拼的 */
const FALL = [[310, 380, 9, 1, 0, 0], [670, 520, 11, 1.7, 3, 4.5], [1090, 640, 6, 2.4, 9, 7]];
/** 下雪：垫在 host 最底下（图和字都在上面）。每层铺满一种砖，往下走一块砖的高就接上开头（xmas.css 的 xm-snow） */
export function snowfall(host) {
  const layer = ([w, h, dots, r, flakes, R], i) => {
    const q = rng(i * 7 + 21), at = () => [F(12 + q() * (w - 24)), F(12 + q() * (h - 24))];
    let s = '';
    for (let k = 0; k < dots; k++) { const [x, y] = at(); s += `<circle class="fd" cx="${x}" cy="${y}" r="${F(r * (0.8 + q() * 0.5))}"/>`; }
    for (let k = 0; k < flakes; k++) { const [x, y] = at(); s += flakeArt(x, y, F(R * (0.75 + q() * 0.5))); }
    return `<i class="l${i}"><svg style="--h:${h}px"><pattern id="xm-snow${i}" width="${w}" height="${h}" patternUnits="userSpaceOnUse">${s}</pattern><rect width="100%" height="100%" fill="url(#xm-snow${i})"/></svg></i>`;
  };
  host.insertAdjacentHTML('afterbegin', `<div class="xm xm-fall" aria-hidden="true">${FALL.map(layer).join('')}</div>`);
  return host.firstElementChild;
}

/**
 * 一对驯鹿隔一阵突然从天上飘过去，从左到右，飞完就收掉。垫在图后面（紧挨着雪），不挡字。
 * sky()：现在能飞的地方 { host, top, bottom }（host 里的上下边，像素），不能飞时给空
 */
export function startDeer(sky) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const fly = () => {
    const at = document.hidden ? null : sky();
    if (!at) { setTimeout(fly, 4000); return; }
    const { host, top, bottom } = at, W = host.offsetWidth, h = Math.max(46, Math.min(74, bottom - top - 12)), wide = h * 2.7, ms = 5200 + W * 2.6;
    host.querySelector('.xm-fall').insertAdjacentHTML('afterend', `<div class="xm xm-deer" style="top:${F(top)}px;height:${F(h)}px" aria-hidden="true">${[false, true].map((red) => `<svg viewBox="0 -4 130 100">${deerArt(red)}</svg>`).join('')}</div>`);
    const el = host.querySelector('.xm-deer'), steps = 12, room = Math.max(6, bottom - top - h);
    // 一路轻轻起伏，中间高、两头低
    const run = el.animate(Array.from({ length: steps + 1 }, (_, i) => { const u = i / steps; return { transform: `translate(${F(-wide + u * (W + wide))}px, ${F(room * (1 - Math.sin(Math.PI * u)) + 3 * Math.sin(u * 14))}px)` }; }), { duration: ms, fill: 'both' });
    setTimeout(() => { run.cancel(); el.remove(); setTimeout(fly, 30000 + Math.random() * 30000); }, ms);
  };
  setTimeout(fly, 5000);
}

/** 元素在 area 里的框（[左, 上, 右, 下]），给 place 用 */
export const rectsIn = (area, els) => {
  const o = area.getBoundingClientRect();
  return [...els].map((e) => e.getBoundingClientRect()).filter((r) => r.width || r.height).map((r) => [r.left - o.left, r.top - o.top, r.right - o.left, r.bottom - o.top]);
};

// ---------- 亮灭 ----------
let timer = 0, beat = 0;
/** 灯一拍一拍往前走（一拍 0.8 秒，直接换、不渐变：几百盏灯一秒只重画一两次）；老人隔一会儿眨一下眼。页面藏着、系统要少动画时停下 */
export function startLights() {
  if (timer || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  timer = setInterval(() => {
    if (document.hidden) return;
    beat = (beat + 1) % 4;
    for (const g of document.querySelectorAll('.xm-lights, .xm-tree')) g.setAttribute('data-beat', beat);
  }, 800);
  setInterval(() => {
    const s = document.hidden ? null : document.querySelector('.xm-santa');
    if (!s) return;
    s.classList.add('wink');
    setTimeout(() => s.classList.remove('wink'), 150);
  }, 4300);
}
