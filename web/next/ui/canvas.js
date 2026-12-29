// 画布（中间那块）的零件，生成器和预览器共用（样式 canvas.css）：
// 夜里的星点（白天的细线格子是样式里的背景）、蓝图外面一圈尺寸线和坐标、提示、底栏、点了东西出来的小卡片。
// 照样图 out/redesign-1217/kit.mjs 的 grid、plan.mjs 的 frame、viewer.mjs 的底栏和卡片。颜色都走样式里的类，换深浅色不用重画
import { html, raw } from './html.js';
import { icon, labelOf } from './icon.js';
import { plus, minus } from './glyphs.js';
import { blueprintScreen, phone } from './phone.js';

const F = (n) => +Number(n).toFixed(2);

/** 夜里画布上的星点：24 一格，离边 66 以内偶尔亮一点。ox、oy 让点和蓝图左上角对齐（同样图的随机种子，点的位置一样） */
export const starfield = (w, h, ox = 0, oy = 0) => {
  let q = 25220033, out = '';
  const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647;
  for (let y = oy + Math.ceil(-oy / 24) * 24; y < h; y += 24) {
    for (let x = ox + Math.ceil(-ox / 24) * 24; x < w; x += 24) {
      const k = rnd();
      if (x < 4 || y < 4 || x > w - 4 || y > h - 4) continue;
      const rim = Math.min(x, y, w - x, h - y) < 66;
      const [r, c] = rim && k > 0.96 ? [1.25, 1] : rim && k > 0.86 ? [0.95, 2] : k > 0.6 ? [0.7, 3] : [0.55, 4];
      out += `<circle class="s${c}" cx="${F(x)}" cy="${F(y)}" r="${r}"/>`;
    }
  }
  return raw(`<svg class="nx-stars" width="${w}" height="${h}" aria-hidden="true">${out}</svg>`);
};

/** 箭头三角（尺寸线两头）：从 (x, y) 朝 (dx, dy) 方向，长 9、半宽 2.6 */
const tri = (x, y, dx, dy, k = 9, t = 2.6) => `<path class="f-tri" d="M${F(x)} ${F(y)}L${F(x + dx * k + dy * t)} ${F(y + dy * k + dx * t)}L${F(x + dx * k - dy * t)} ${F(y + dy * k - dx * t)}Z"/>`;

// 30 号尺寸字从基线往上 27.6，12 号刻度字往下 3。再留 8、5 像素，向上取整到 4 的倍数。
const DIM_Y = -1.75 * 24, DIM_BASE = DIM_Y + 11, TICK_BASE = 32;
const roundUp4 = (v) => Math.ceil(v / 4) * 4;
export const FRAME_MIN_PAD = { t: roundUp4(-DIM_BASE + 27.6 + 8), b: roundUp4(TICK_BASE + 3 + 5) };

// 两页共用一套全图留白。分屏详情在工具栏下，只有楼层图要多留位置。手机沿用原取景。
const WIDE = { l: 59, r: 79, ...FRAME_MIN_PAD };
const NARROW = { l: 36, r: 60, ...FRAME_MIN_PAD };
export const PHONE_VIEW_PAD = { l: 36, r: 60, t: 44, b: 30 };
export function framePad(box, { w, h }, mode, single) {
  if (single) return mode === 'floors' ? { ...NARROW, b: 250 } : NARROW;
  if (mode !== 'view') return { ...WIDE, t: 84, b: 308 };
  // 取景中心由 (t - b) / 2 决定。按宽放得下时保留原来的 +10，余高不够才让出下方的空白。
  const room = box.clientHeight - (box.clientWidth - WIDE.l - WIDE.r) * h / w - WIDE.t;
  return { ...WIDE, b: Math.max(WIDE.b, Math.min(room, WIDE.t - 20)) };
}

/** 分屏时，标题被底部 72 像素的动作栏挡住才把画布顶对齐窗口。只在用户展开详情时调用。 */
export function revealDetail(canvas, title) {
  if (!title || !blueprintScreen().matches || phone()) return;
  const { top, bottom } = title.getBoundingClientRect();
  if (top >= 0 && bottom <= innerHeight - 72) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  canvas.scrollIntoView({ block: 'start', behavior: reduce ? 'instant' : 'smooth' });
}

/** 旧版尺寸字多大（格）：一般 1 格高，大图跟着长，最多 1.8 格（同 web/src/drawing.js） */
const oldDimSize = (W, H) => Math.min(1.8, Math.max(1, Math.max(W, H) / 90));
/** 旧版那圈伸出蓝图多远（格）：左边是刻度数（中心在 -0.85，按位数估半宽），右、上是尺寸线加半个字高，下边是刻度数。生成器算全图留白用 */
export const oldFrameReach = (W, H) => {
  const ds = oldDimSize(W, H);
  return { l: 0.9 + String(Math.max(0, Math.floor((H - 1) / 5) * 5)).length * 0.18, r: 1.4 + ds / 2, t: 1.4 + ds / 2, b: 1.3 };
};
/** 这一格的刻度让给了进出口的图标没有（gaps 是 sheet.js 的 portGaps）；r 是字的半高（格） */
const hid = (list, v, r = 0) => !!list?.some((p) => Math.abs(p - v) < 0.5 + r);
/** 照旧版 4.6 的图框和尺寸线（web/src/drawing.js「外框、尺寸线、标尺」原样搬过来，用户 12/25「我只想要跟原版一样的效果」）：
 *  全按格画，跟着缩放一起变大变小（线宽、字也是）；框线就是蓝图那一圈，不伸出角；上边、右边各一道尺寸线，两头一道斜杠，中间断开写「80x」；
 *  下边、左边每格一个刻度（每 5 格长一点、写一个数）。颜色在 canvas.css 的 .nx-frame.old（夜里是旧版深色那几个灰） */
const oldFrame = (W, H, U, [lw, lh], gaps) => {
  const k = (v) => F(v * U); // 格 → 像素
  const ds = oldDimSize(W, H), half = (ds * 2.6 + 1.2) / 2; // 旧版是字底下一块纸色把线断开，宽 ds × 2.6 + 1.2
  // 右边、上边放了进出口图标的（占 1 格），那道尺寸线往外挪一点，字不压着图标
  const R = W + 1.35 + (gaps?.right ? 0.35 : 0), T = -1.35 - (gaps?.top ? 0.35 : 0);
  const lines = `M0 ${k(-0.4)}V${k(T)}M${k(W)} ${k(-0.4)}V${k(T)}`
    + `M0 ${k(T)}H${k(W / 2 - half)}M${k(W / 2 + half)} ${k(T)}H${k(W)}`
    + `M${k(-0.2)} ${k(T + 0.25)}L${k(0.2)} ${k(T - 0.25)}M${k(W - 0.2)} ${k(T + 0.25)}L${k(W + 0.2)} ${k(T - 0.25)}`
    + `M${k(W + 0.4)} 0H${k(R)}M${k(W + 0.4)} ${k(H)}H${k(R)}`
    + `M${k(R)} 0V${k(H / 2 - half)}M${k(R)} ${k(H / 2 + half)}V${k(H)}`
    + `M${k(R - 0.25)} ${k(-0.2)}L${k(R + 0.25)} ${k(0.2)}M${k(R - 0.25)} ${k(H - 0.2)}L${k(R + 0.25)} ${k(H + 0.2)}`;
  const text = (x, y, v, size, cls) => `<text class="${cls}" x="${x}" y="${y}" font-size="${F(size * U)}" text-anchor="middle" dominant-baseline="central">${v}</text>`;
  let ticks = '', coords = '';
  for (let x = 0; x < W; x++) if (!hid(gaps?.bottom, x + 0.5)) ticks += `M${k(x + 0.5)} ${k(H)}v${k(x % 5 ? 0.1 : 0.24)}`;
  for (let y = 0; y < H; y++) if (!hid(gaps?.left, H - y - 0.5)) ticks += `M0 ${k(H - y - 0.5)}h${k(y % 5 ? -0.1 : -0.24)}`;
  for (let x = 0; x < W; x += 5) if (!hid(gaps?.bottom, x + 0.5, 0.31)) coords += text(k(x + 0.5), k(H + 0.95), x, 0.62, 'o-axis');
  for (let y = 0; y < H; y += 5) if (!hid(gaps?.left, H - y - 0.5, 0.31)) coords += text(k(-0.85), k(H - y - 0.5), y, 0.62, 'o-axis');
  return raw(`<g class="nx-frame old">`
    + `<rect class="o-frame" width="${k(W)}" height="${k(H)}" stroke-width="${F(0.07 * U)}"/>`
    + `<path class="o-line" d="${lines}" stroke-width="${F(0.05 * U)}"/>`
    + text(k(W / 2), k(T), `${lw}x`, ds, 'o-dim')
    + `<g transform="translate(${k(R)} ${k(H / 2)}) rotate(-90)">${text(0, 0, `${lh}x`, ds, 'o-dim')}</g>`
    + `<path class="o-line" d="${ticks}" stroke-width="${F(0.04 * U)}"/>${coords}</g>`);
};

/** 蓝图外面一圈：四边的框线、上面量宽、右边量高（格数）、下边和左边的刻度（每 5 格一个数）。
 *  W、H 是格数，U 是一格多少像素；原点是蓝图左上角，放进画布时外面套 translate。
 *  old：生成器用旧版那圈（上面的 oldFrame）；gaps：放了进出口图标的几格，刻度让开、尺寸线往外挪（sheet.js 的 portGaps） */
export const frameSvg = (W, H, U, { label = [W, H], step = 1, old = false, gaps = null } = {}) => {
  if (old) return oldFrame(W, H, U, label, gaps);
  const x1 = W * U, y1 = H * U, o = 8, up = gaps?.top ? Math.min(0, -1.3 * U - DIM_Y) : 0, y = DIM_Y + up, m = x1 / 2, X = x1 + Math.max(1.5 * 24, gaps?.right ? 1.3 * U : 0), n = y1 / 2, r = 6 / U;
  // 刻度每 step 格一个（格子太小时 5、25 格一个，免得挤成一片），每 5 个长一点、写一个数
  let ticks = '';
  for (let i = 0; i < W; i += step) if (!hid(gaps?.bottom, i + 0.5)) ticks += `M${F((i + 0.5) * U)} ${F(y1 + 8)}v${(i / step) % 5 ? 4 : 9}`;
  for (let i = 0; i < H; i += step) if (!hid(gaps?.left, H - i - 0.5)) ticks += `M${-8} ${F(y1 - (i + 0.5) * U)}h-${(i / step) % 5 ? 4 : 9}`;
  let coords = '';
  for (let i = 0; i < W; i += 5 * step) if (!hid(gaps?.bottom, i + 0.5, r)) coords += `<text class="f-coord" x="${F((i + 0.5) * U)}" y="${F(y1 + TICK_BASE)}" text-anchor="middle">${i}</text>`;
  for (let i = 0; i < H; i += 5 * step) if (!hid(gaps?.left, H - i - 0.5, r)) coords += `<text class="f-coord" x="-22" y="${F(y1 - (i + 0.5) * U + 4.5)}" text-anchor="end">${i}</text>`;
  // 长尺寸也要给「格」和两端空白留位置。按一位最多 18 像素估，短数沿用原断口。
  const halfGap = (v, min) => Math.max(min, String(v).length * 9 + 18);
  const dx = halfGap(label[0], 44), dy = halfGap(label[1], 40);
  return raw(`<g class="nx-frame">`
    + `<path class="f-line" d="M${-o} 0H${x1 + o}M${-o} ${y1}H${x1 + o}M0 ${-o}V${y1 + o}M${x1} ${-o}V${y1 + o}"/>`
    + `<path class="f-line" d="M0 -12V${y - 8}M${x1} -12V${y - 8}M0 ${y}H${F(m - dx)}M${F(m + dx)} ${y}H${x1}"/>${tri(0, y, 1, 0)}${tri(x1, y, -1, 0)}`
    + `<text class="f-num" x="${F(m)}" y="${F(DIM_BASE + up)}" text-anchor="middle">${label[0]}<tspan dx="5">格</tspan></text>`
    + `<path class="f-line" d="M${x1 + 12} 0H${X + 8}M${x1 + 12} ${y1}H${X + 8}M${X} 0V${F(n - dy)}M${X} ${F(n + dy)}V${y1}"/>${tri(X, 0, 0, 1)}${tri(X, y1, 0, -1)}`
    + `<g transform="translate(${X} ${F(n)}) rotate(-90)"><text class="f-num" y="11" text-anchor="middle">${label[1]}<tspan dx="5">格</tspan></text></g>`
    + `<path class="f-tick" d="${ticks}"/>${coords}</g>`);
};

/**
 * 底下的格子跟着刻度走（用户 12/19：缩放时格子变得很怪，要和刻度绑在一起）：一道格子线正对一个刻度（刻度在格子正中，见 frameSvg），
 * 每 5 个小格一道深一点的。小格多大都画（用户 12/25「细的网格也需要显示啊」）：一小格就是蓝图的一格，密到 4 像素以下才换成 5 格一小格（再小 25 格）；
 * 越密越淡，换档前后深浅接得上，不会糊成一片，也不会忽然只剩粗格。
 * 写成画布上的样式变量 --gx、--gy（线从哪起）、--g5、--g1（深线、浅线隔多远）、--gk5、--gk1（各画几成深），格子的样式照它们画。
 * x、y 是蓝图外沿左上角在画布上的位置，U 一格多少像素，H 蓝图几格高
 */
export function gridVars(el, { x, y, U, H }) {
  if (!(U > 0)) return; // 手机上画布没显示时宽是 0：不挡住的话下面那圈一直转，整页卡死（12/25 点检查出）；显示出来会再算一遍
  let t = U;
  while (t < 4) t *= 5;
  const T = 5 * t, dim = (v, a, b, lo) => +(lo + (1 - lo) * Math.min(1, Math.max(0, (v - a) / (b - a)))).toFixed(3), m = (v) => ((v % T) + T) % T, F = (n) => +n.toFixed(4); // 多留几位：格子一张张铺过去，两位小数的差会攒起来
  // 刻度是 1 像素宽、正中在 (i + 0.5) 格处；竖的刻度从下往上数。格子线是格子图案左（上）边 1 像素，往回挪半个像素正好盖住刻度
  el.style.setProperty('--gx', `${F(m(x + 0.5 * U - 0.5))}px`);
  el.style.setProperty('--gy', `${F(m(y + (H - 0.5) * U - 0.5))}px`);
  el.style.setProperty('--g5', `${F(T)}px`);
  el.style.setProperty('--g1', `${F(t)}px`);
  el.style.setProperty('--gk5', String(dim(T, 20, 60, .5)));
  el.style.setProperty('--gk1', String(dim(t, 4, 14, .5)));
}

/** 画布最下面那一行提示（平时才有） */
export const hint = (text) => html`<p class="nx-hint bl">${text}</p>`;

/** 底栏：左边几个页签（选中的上面一道粗线；预览器、生成器画好后是看哪一层，生成器开场是原理图、布局图），旁边小字按钮；
 *  一个页签是 [值, 字, { act 点了走别的动作, off 现在点不了的原因，灰掉、指着写它 }]，第三项平常没有；
 *  右边缩放，或者一行说明（note），bare 时右边空着。extra 是一个字（act 为 extra）或者 [[act, 字, 开着没有], …]（第三项给了就是开关，开着的加粗）；
 *  reads 是接在后面的几个读数（生成器的，已经拼好的 HTML） */
export const canvasBar = ({ tabs, active, extra = '', reads = '', zoom = '100%', disabled = false, tabAct = 'floor', note = '', noteKeep = false, say = '', label = '看哪一层', copyImage = false, bare = false }) => {
  const extras = Array.isArray(extra) ? extra : extra ? [['extra', extra]] : [];
  return html`<div class="nx-cbar${disabled ? ' off' : ''}"${disabled ? html` inert` : ''}>
<div class="nx-ctabs" role="tablist" aria-label="${label}">${tabs.map(([v, t, { act = tabAct, off = '' } = {}]) => html`<button type="button" role="tab" class="${v === active ? 'on' : ''}" aria-selected="${v === active ? 'true' : 'false'}" data-act="${act}" data-v="${v}"${off ? html` disabled title="${off}"` : ''}><span class="bl">${t}</span></button>`)}</div>
${extras.map(([act, t, on]) => html`<button class="nx-cextra${on ? ' on' : ''}" type="button" data-act="${act}"${on == null ? '' : html` aria-pressed="${on ? 'true' : 'false'}"`}><span class="bl">${t}</span></button>`)}${reads}
${say || (note ? html`<p class="nx-cnote bl${noteKeep ? ' keep' : ''}">${note}</p>` : bare ? '' : html`<div class="nx-zoom"><button type="button" data-act="fit"><span class="bl">全图</span></button><button class="nx-zg" type="button" data-act="zoom-out" aria-label="缩小">${minus(11)}</button><span class="nx-zoom-v num bl">${zoom}</span><button class="nx-zg" type="button" data-act="zoom-in" aria-label="放大">${plus(11)}</button>${copyImage ? html`<button class="nx-cimg" type="button" data-act="copy-image"><span class="bl">复制图片</span></button>` : ''}<button type="button" data-act="big"><span class="bl">大图</span></button></div>`)}
</div>`;
};

/** 小卡片多高：进出料每行 30，3 行是 180（同样图） */
export const cardHeight = (rows) => 63.5 + rows * 30 + 26.5;

/** 点了东西出来的小卡片（196 宽）：标题和「收起」、一行说明、进出料各一行、最下面一行小字 */
export const detailCard = ({ title, sub = '', rows = [], foot = '', close = '收起', x, y }) => html`<div class="nx-card" style="left:${x}px;top:${y}px;--h:${cardHeight(rows.length)}px">
<h3 class="nx-card-t bl">${title}</h3><button class="nx-card-x" type="button" data-act="close"><span class="bl">${close}</span></button>
${sub ? html`<p class="nx-card-s bl">${sub}</p>` : ''}
${rows.length ? html`<ul class="nx-card-rows">${rows.map(([k, name, n]) => html`<li class="nx-crow"><span class="nx-crow-k bl">${k}</span>${icon(name)}<span class="bl">${labelOf(name)}</span><span class="nx-crow-v num bl">${n}</span></li>`)}</ul>` : ''}
${foot ? html`<p class="nx-card-f bl">${foot}</p>` : ''}
</div>`;

/**
 * 楼层图（预览器、生成器看 L1–L3 时贴着画布底）：每层斜着叠起来（细线），选中的那层框和字是深的，右边写 L 几、几格。
 * m 是 ui/sheet.js 的图纸模型；floorSvg 画一层（sheet.js 的，页面传进来，免得这里带上画图那块代码）；cls 是外层 SVG 的类名
 */
export function floorStack(m, { w, h, floor, floorSvg, cls = 'vw-floors' }) {
  const list = m.floors.filter((f) => f.cells.size), W = m.bounds.w, H = m.bounds.h;
  const k = Math.min(5.1, 221 / ((W + H) * 0.866)), ax = w / 2 - 40, lx = w / 2 + 140, gy = Math.min(60, 180 / Math.max(1, list.length - 1));
  let s = `<text class="vw-note" x="${F(lx)}" y="${h - 246}">楼层</text>`;
  list.forEach((fl, i) => {
    const oy = h - 100 - i * gy, on = fl.z === floor;
    const t = `matrix(${F(0.866 * k)} ${F(0.5 * k * 0.62)} ${F(-0.866 * k)} ${F(0.5 * k * 0.62)} ${F(ax - (W - H) * 0.433 * k)} ${F(oy - (W + H) * 0.25 * k * 0.62)})`;
    s += `<g transform="${t}"><rect class="vw-floor ${on ? 'on' : 'off'}" width="${F(W)}" height="${F(H)}" fill-opacity="${i ? 0.78 : 1}"/>${floorSvg(m, fl.z)}</g>`;
    s += `<text class="vw-lab${on ? ' on' : ''}" x="${F(lx)}" y="${F(oy + 6)}">L${fl.z + 1}</text><text class="vw-cells" x="${F(lx)}" y="${F(oy + 22)}">${fl.cells.size} 格</text>`;
  });
  return `<svg class="${cls} nx-sheet" width="${w}" height="${h}" aria-label="楼层图">${s}</svg>`;
}

/** 看某一层时主图上别的层的带子淡下去（样式写进 box 里的一个 <style>；z 为 null 放开）。生成器、预览器共用 */
export function dimFloors(box, z) {
  let st = box.querySelector('style.nx-dimf');
  if (z == null) return st?.remove();
  if (!st) box.append(st = Object.assign(document.createElement('style'), { className: 'nx-dimf' }));
  st.textContent = `.rn:not([data-z='${Number(z)}']),.via{opacity:.3}`;
}
