// 消耗页新建筑的平面图（2026/12/08 用户从 out/building-new-1208 的六选一里挑定）：蓄电器 3（闪电）、高频激光塔 5（双翼）、
// 高斯机枪塔 6、聚爆加农炮 6、磁化电浆炮 6、导弹防御塔 6（写实）；无线输电塔是电力感应塔换成蓝色（蓝 A）；
// 轨道采集器是物流站的亲戚（照 line-v3.mjs 的 stationShape 缩小），用户先挑第 5 版、又改成第 6 版（极简：八角外框、一圈盘沿、中间的塔，不画站口和四角线框）。
// 风格同 line-v3.mjs（同一套颜色、三级线宽、斜线图案 o.hatch），接口照 factoryShape：(cx, cy, w, h, o)，单位格。
export const PAPER = '#112f52';
export const LINE = '#eef5ff';
export const FINE = '#a9c4e0';
export const FAINT = '#7394b8';
export const POWER = '#ffd666';
const HEAVY = 0.085, MED = 0.055, THIN = 0.035;

const F3 = (n) => +n.toFixed(3);
const P = (x, y) => `${F3(x)} ${F3(y)}`;
const seg = (x1, y1, x2, y2, c, w, extra = '') => `<path d="M${P(x1, y1)}L${P(x2, y2)}" stroke="${c}" stroke-width="${w}" fill="none"${extra}/>`;
const ring = (x, y, r, c, w, fill = 'none', extra = '') => `<circle cx="${F3(x)}" cy="${F3(y)}" r="${F3(r)}" fill="${fill}" stroke="${c}" stroke-width="${w}"${extra}/>`;
const dot = (x, y, r, c) => `<circle cx="${F3(x)}" cy="${F3(y)}" r="${F3(r)}" fill="${c}"/>`;
const rectD = (x0, y0, x1, y1) => `M${P(x0, y0)}H${F3(x1)}V${F3(y1)}H${F3(x0)}Z`;
const pol = (cx, cy, r, deg) => [cx + r * Math.cos(deg * Math.PI / 180), cy + r * Math.sin(deg * Math.PI / 180)];
const circD = (x, y, r) => `M${P(x - r, y)}A${F3(r)} ${F3(r)} 0 1 0 ${P(x + r, y)}A${F3(r)} ${F3(r)} 0 1 0 ${P(x - r, y)}Z`;
const polyD = (pts) => `M${pts.map(([x, y]) => P(x, y)).join('L')}Z`;
/** 正 n 边形的顶点（顺时针，图上 y 朝下）；r 是外接圆半径 */
const ngon = (x, y, r, n, a0) => Array.from({ length: n }, (_, i) => pol(x, y, r, a0 + i * 360 / n));
/** 四角各切掉 c 的长方 */
const cham = (x0, y0, x1, y1, c) => [[x0 + c, y0], [x1 - c, y0], [x1, y0 + c], [x1, y1 - c], [x1 - c, y1], [x0 + c, y1], [x0, y1 - c], [x0, y0 + c]];
/** 环上的一段：半径 r0 到 r1、角度 a 两边各 s 度（图上角度：0 朝右、90 朝下） */
const arcBand = (x, y, r0, r1, a, s) => `M${P(...pol(x, y, r1, a - s))}A${F3(r1)} ${F3(r1)} 0 0 1 ${P(...pol(x, y, r1, a + s))}L${P(...pol(x, y, r0, a + s))}A${F3(r0)} ${F3(r0)} 0 0 0 ${P(...pol(x, y, r0, a - s))}Z`;
const spoke = (cx, cy, r0, r1, deg, c, w) => seg(...pol(cx, cy, r0, deg), ...pol(cx, cy, r1, deg), c, w);
const glint = (x, y, r) => `<path d="M${P(x - r * 0.62, y - r * 0.25)}A${F3(r * 0.7)} ${F3(r * 0.7)} 0 0 1 ${P(x - r * 0.15, y - r * 0.68)}" fill="none" stroke="${FINE}" stroke-width="${THIN}" stroke-linecap="round"/>`;

let HID = 'h', UID = 0;
const tone = (d, t = '', extra = '') => `<path d="${d}" fill="url(#${HID}${t})"${extra}/>`;
const line = (d, c = FINE, w = MED) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="miter"/>`;
const solid = (d, c = FINE, w = MED) => `<path d="${d}" fill="${PAPER}" stroke="${c}" stroke-width="${w}" stroke-linejoin="miter"/>`;
const filled = (d, t = '', c = FINE, w = MED) => `<path d="${d}" fill="${PAPER}"/>` + tone(d, t) + line(d, c, w);
const band = (x, y, r1, r2, t = '') => tone(circD(x, y, r1) + circD(x, y, r2), t, ' fill-rule="evenodd"');
const def = (f) => (cx, cy, w, h, o = {}) => { HID = o.hatch ?? 'h'; return f(cx, cy, w, h, o); };

// —— 外框三种：长方（照 withBand）、多边形、圆。阴影带都在右下两边，斜线用最疏的一档 -l
/** 带宽：照 building-shapes.mjs 的 bandT（0.3 起，短边超过 3.6 格后每格加 0.12，到 0.6 封顶） */
export const bandT = (w, h) => Math.min(0.6, 0.3 + Math.max(0, Math.min(w, h) - 3.6) * 0.12);
function rectFrame(cx, cy, w, h, t = bandT(w, h)) {
  const x0 = cx - w / 2, y0 = cy - h / 2, x1 = cx + w / 2, y1 = cy + h / 2, d = rectD(x0, y0, x1, y1);
  return `<path d="${d}" fill="${PAPER}"/>` + `<path d="M${P(x1, y0)}V${F3(y1)}H${F3(x0)}L${P(x0 + t, y1 - t)}H${F3(x1 - t)}V${F3(y0 + t)}Z" fill="url(#${HID}-l)"/>` + `<path d="${d}" fill="none" stroke="${LINE}" stroke-width="${HEAVY}" stroke-linejoin="miter"/>`;
}
/** 多边形顶点顺时针（图上），每条边往里收 t：相邻两条收进去的边求交点 */
function inset(pts, t) {
  const n = pts.length, L = pts.map((p, i) => {
    const q = pts[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], k = Math.hypot(dx, dy);
    return { x: p[0] - dy / k * t, y: p[1] + dx / k * t, dx: dx / k, dy: dy / k };
  });
  return L.map((b, i) => {
    const a = L[(i + n - 1) % n], den = a.dx * b.dy - a.dy * b.dx, s = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / den;
    return [a.x + a.dx * s, a.y + a.dy * s];
  });
}
/** 多边形外框：右下那一半（过中心的 45 度斜线以下）的边带铺疏斜线 */
function polyFrame(pts, cx, cy, t) {
  const d = polyD(pts), id = `${HID}-k${++UID}`, B = 30;
  return `<path d="${d}" fill="${PAPER}"/><clipPath id="${id}"><path d="${polyD([[cx + B, cy - B], [cx + B, cy + B], [cx - B, cy + B]])}"/></clipPath>` +
    `<path d="${d}${polyD(inset(pts, t))}" fill="url(#${HID}-l)" fill-rule="evenodd" clip-path="url(#${id})"/>` + line(d, LINE, HEAVY);
}
/** 圆外框：右下半圈的环带铺疏斜线（从右上 45 度走到左下 45 度） */
function circFrame(cx, cy, r, t) {
  return ring(cx, cy, r, 'none', 0, PAPER) + tone(arcBand(cx, cy, r - t, r, 45, 90), '-l') + ring(cx, cy, r, LINE, HEAVY);
}

const AT = 0.24;

export const accumulator3 = def((cx, cy, w, h) => {
  // 闪电：里面收一圈细线，中间一道填密斜线的闪电
  const ox = cx - AT / 2, oy = cy - AT / 2;
  const bolt = [[0.22, -0.85], [-0.42, 0.12], [-0.04, 0.12], [-0.22, 0.85], [0.42, -0.14], [0.04, -0.14]].map(([u, v]) => [ox + u, oy + v]);
  return rectFrame(cx, cy, w, h, AT) + line(rectD(ox - 0.8, oy - 0.95, ox + 0.8, oy + 0.95), FINE, THIN) + filled(polyD(bolt), '-d', LINE, MED);
});

const barrel = (x0, y0, x1, y1, t = '-d') => filled(rectD(x0, y0, x1, y1), t, FINE, THIN);

export const gauss6 = def((cx, cy, w, h) => {
  // 护甲板：里面收一圈细线，方炮身两边各一块疏斜线的护甲，双管带管口
  const x0 = cx - w / 2, y0 = cy - h / 2, t = bandT(w, h);
  let s = rectFrame(cx, cy, w, h) + line(rectD(x0 + 0.24, y0 + 0.24, x0 + w - t - 0.14, y0 + h - t - 0.14), FAINT, THIN);
  for (const sx of [-1, 1]) {
    const a = cx + sx * 0.12, b = cx + sx * 0.3;
    s += barrel(Math.min(a, b), cy - 1.16, Math.max(a, b), cy - 0.4) + solid(rectD(Math.min(a, b) - 0.05, cy - 1.32, Math.max(a, b) + 0.05, cy - 1.16), FINE, THIN);
    s += filled(rectD(Math.min(cx + sx * 0.46, cx + sx * 0.78), cy - 0.25, Math.max(cx + sx * 0.46, cx + sx * 0.78), cy + 0.62), '-l', FINE, THIN);
  }
  return s + solid(rectD(cx - 0.46, cy - 0.45, cx + 0.46, cy + 0.66), LINE, MED);
});

const blade = (cx, cy, a) => {
  const p1 = pol(cx, cy, 0.52, a - 28), tip = pol(cx, cy, 1.72, a + 22), c1 = pol(cx, cy, 1.55, a - 30), c2 = pol(cx, cy, 1.05, a + 28), p2 = pol(cx, cy, 0.52, a + 28);
  return `M${P(...p1)}Q${P(...c1)} ${P(...tip)}Q${P(...c2)} ${P(...p2)}Z`;
};

export const laser5 = def((cx, cy, w, h) => {
  // 双翼：方外框，左右两片密斜线的弧形线圈，中间一根竖着的发射筒，底下圆转轴
  let s = rectFrame(cx, cy, w, h);
  for (const a of [0, 180]) s += filled(arcBand(cx, cy, 1.15, 1.6, a, 50), '-d', FINE, MED);
  s += solid(rectD(cx - 0.22, cy - 1.7, cx + 0.22, cy), LINE, MED) + seg(cx, cy - 1.5, cx, cy - 0.4, FAINT, THIN);
  return s + solid(circD(cx, cy + 0.2, 0.4), LINE, MED) + dot(cx, cy + 0.2, 0.1, POWER);
});

const cannonHead = (cy) => cy + 0.2;

export const cannon6 = def((cx, cy, w, h) => {
  // 写实：里面收一圈细线，疏斜线机身，圆炮头两侧弧形护甲、一圈螺栓，炮管两道箍、开槽炮口
  const x0 = cx - w / 2, y0 = cy - h / 2, t = bandT(w, h), hy = cannonHead(cy);
  let s = rectFrame(cx, cy, w, h) + line(rectD(x0 + 0.3, y0 + 0.3, x0 + w - t - 0.2, y0 + h - t - 0.2), FAINT, THIN);
  s += tone(rectD(cx - 2.0, cy - 1.21, cx + 2.0, cy + 1.17), '-l') + line(rectD(cx - 2.0, cy - 1.21, cx + 2.0, cy + 1.17), FINE, THIN);
  s += solid(rectD(cx - 0.4, y0 + 0.7, cx + 0.4, hy - 1.35), LINE, MED);
  for (const y of [y0 + 1.15, y0 + 1.75]) s += solid(rectD(cx - 0.52, y, cx + 0.52, y + 0.16), FINE, THIN);
  s += solid(rectD(cx - 0.6, y0 + 0.3, cx + 0.6, y0 + 0.75), LINE, MED) + seg(cx - 0.6, y0 + 0.52, cx - 0.22, y0 + 0.52, FAINT, MED) + seg(cx + 0.22, y0 + 0.52, cx + 0.6, y0 + 0.52, FAINT, MED);
  for (const a of [0, 180]) s += filled(arcBand(cx, hy, 1.4, 1.78, a, 38), '', FINE, THIN);
  s += solid(circD(cx, hy, 1.4), LINE, MED);
  for (let a = 30; a < 360; a += 60) s += dot(...pol(cx, hy, 1.1, a), 0.07, FAINT);
  return s + ring(cx, hy, 0.75, FINE, THIN);
});

export const plasma6 = def((cx, cy, w, h) => {
  // 写实：里面收一圈细线，八根撑杆，圆盘座带疏斜线环带，炮头带高光，双电轨尽头一只小球
  const x0 = cx - w / 2, y0 = cy - h / 2, t = bandT(w, h), ix1 = x0 + w - t - 0.2, iy1 = y0 + h - t - 0.2;
  let s = rectFrame(cx, cy, w, h) + line(rectD(x0 + 0.3, y0 + 0.3, ix1, iy1), FAINT, THIN);
  const mx = (x0 + 0.3 + ix1) / 2, my = (y0 + 0.3 + iy1) / 2;
  for (const [ex, ey] of [[x0 + 0.3, y0 + 0.3], [ix1, y0 + 0.3], [ix1, my], [ix1, iy1], [mx, iy1], [x0 + 0.3, iy1], [x0 + 0.3, my]]) s += seg(ex, ey, cx, cy, FAINT, MED);
  s += solid(circD(cx, cy, 3.0), FINE, MED) + band(cx, cy, 3.0, 2.4, '-l') + ring(cx, cy, 2.4, FINE, THIN);
  s += filled(rectD(cx - 0.72, y0 + 0.9, cx - 0.4, cy - 1.5), '-d', FINE, THIN) + filled(rectD(cx + 0.4, y0 + 0.9, cx + 0.72, cy - 1.5), '-d', FINE, THIN);
  s += solid(circD(cx, y0 + 0.75, 0.34), LINE, MED) + dot(cx, y0 + 0.75, 0.12, FINE);
  return s + solid(circD(cx, cy, 1.6), LINE, MED) + ring(cx, cy, 1.15, FINE, THIN) + glint(cx, cy, 1.15);
});

export const missile6 = def((cx, cy, w, h) => {
  // 写实：里面收一圈细线，两侧疏斜线导轨，发射箱北边两角切掉，四只双圈发射口
  const x0 = cx - w / 2, y0 = cy - h / 2, t = bandT(w, h);
  let s = rectFrame(cx, cy, w, h) + line(rectD(x0 + 0.28, y0 + 0.28, x0 + w - t - 0.18, y0 + h - t - 0.18), FAINT, THIN);
  for (const sx of [-1, 1]) { const a = cx + sx * 1.68, b = cx + sx * 2.0; s += filled(rectD(Math.min(a, b), cy - 1.8, Math.max(a, b), cy + 1.6), '-l', FINE, THIN); }
  s += solid(polyD([[cx - 1.5, cy - 1.15], [cx - 1.1, cy - 1.55], [cx + 1.1, cy - 1.55], [cx + 1.5, cy - 1.15], [cx + 1.5, cy + 1.55], [cx - 1.5, cy + 1.55]]), LINE, MED);
  for (const x of [-0.68, 0.68]) for (const y of [-0.74, 0.8]) s += ring(cx + x, cy + y, 0.46, FINE, MED) + filled(circD(cx + x, cy + y, 0.22), '-d', FINE, THIN);
  return s;
});

export const wirelessShape = (x, y, color) => `<circle cx="${F3(x)}" cy="${F3(y)}" r="0.34" fill="${PAPER}" stroke="${color}" stroke-width="0.08"/><circle cx="${F3(x)}" cy="${F3(y)}" r="0.12" fill="${color}"/>`;

// 轨道采集器：物流站的亲戚（照 line-v3.mjs 的 stationShape 按 6.5 / 6.8 缩小）
// 物流站：八角外框、右下阴影带、里面收一圈细线、四角线框、加号形通道、十二个站口、中间两圈白线的塔。
// 采集器不接带子：一律不画站口；中间的塔是采集盘，正中一个实心点是竖杆（物流站那里写字）
const stGeo = (w) => { const k = w / 6.8, a = 3.4 * k, b = 2.6 * k, t = 0.45 * k; return { k, a, b, t, a2: a - t, b2: b - t * (Math.SQRT2 - 1), m: 1.55 * k, r0: 1.34 * k, r1: 1.7 * k }; };
const stOct = (cx, cy, a, b) => polyD([[-b, -a], [b, -a], [a, -b], [a, b], [b, a], [-b, a], [-a, b], [-a, -b]].map(([u, v]) => [cx + u, cy + v]));
function stFrame(cx, cy, g) {
  const { a, b, t } = g, o = stOct(cx, cy, a, b), mm = a + b - t * Math.SQRT2;
  const Pb = [[a, -b], [a, b], [b, a], [-b, a], [-b + t, a - t], [mm - (a - t), a - t], [a - t, mm - (a - t)], [a - t, -b + t]];
  return `<path d="${o}" fill="${PAPER}"/>` + tone(polyD(Pb.map(([u, v]) => [cx + u, cy + v])), '-l') + `<path d="${o}" fill="none" stroke="${LINE}" stroke-width="0.13"/>` + line(stOct(cx, cy, g.a2, g.b2), FINE, 0.05);
}
const stCorner = (cx, cy, g, sx, sy) => polyD([[g.m, g.m], [g.a2, g.m], [g.a2, g.b2], [g.b2, g.a2], [g.m, g.a2]].map(([u, v]) => [cx + sx * u, cy + sy * v]));
const QUAD = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
/** 中间的采集盘：两圈白线，四道实线（默认对着四角，cross 时对着东南西北），正中竖杆一个实心点 */
function stTower(cx, cy, g, { cross = false, pole = 0.28 } = {}) {
  let s = `<path d="${circD(cx, cy, g.r1)}" fill="${PAPER}"/>`;
  for (const ang of cross ? [0, 90, 180, 270] : [45, 135, 225, 315]) s += spoke(cx, cy, g.r0, g.r1, ang, LINE, 0.055);
  return s + ring(cx, cy, g.r1, LINE, 0.07) + ring(cx, cy, g.r0, LINE, 0.055) + dot(cx, cy, pole, FINE);
}
export const collectorStation6 = def((cx, cy, w) => {
  // 极简：物流站的八角外框和那圈细线，里面只有一圈大盘沿和中间的塔，没有四角线框、没有站口
  const g = stGeo(w);
  return stFrame(cx, cy, g) + ring(cx, cy, g.r1 + 0.62, FINE, MED) + stTower(cx, cy, g);
});
