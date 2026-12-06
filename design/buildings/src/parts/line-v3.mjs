// 建筑素材重画稿（第三版：按用户逐个点选的形体 + 三档斜线）。接口照 web/src/drawing.js：factoryShape(kind, cx, cy, w, h, o)、stationShape、powerShape、deviceShape。
// 三级线：轮廓（占地，最粗）→ 特征线（一眼认出是什么机器）→ 细节线（放大才看）。阴影带的宽度按建筑高矮定。
export const PAPER = '#112f52';
export const LINE = '#eef5ff';
export const FINE = '#a9c4e0';
export const FAINT = '#7394b8';
export const POWER = '#ffd666';
const HEAVY = 0.085, MED = 0.055, THIN = 0.035;

const F3 = (n) => +n.toFixed(3);
const seg = (x1, y1, x2, y2, c, w, extra = '') => `<path d="M${F3(x1)} ${F3(y1)}L${F3(x2)} ${F3(y2)}" stroke="${c}" stroke-width="${w}" fill="none"${extra}/>`;
const ring = (x, y, r, c, w, fill = 'none', extra = '') => `<circle cx="${F3(x)}" cy="${F3(y)}" r="${F3(r)}" fill="${fill}" stroke="${c}" stroke-width="${w}"${extra}/>`;
const rectD = (x0, y0, x1, y1) => `M${F3(x0)} ${F3(y0)}H${F3(x1)}V${F3(y1)}H${F3(x0)}Z`;
const box = (x0, y0, x1, y1, c, w, fill = 'none') => `<path d="${rectD(x0, y0, x1, y1)}" fill="${fill}" stroke="${c}" stroke-width="${w}" stroke-linejoin="miter"/>`;
const poly = (pts, c, w, fill = 'none') => `<path d="M${pts.map(([x, y]) => `${F3(x)} ${F3(y)}`).join('L')}Z" fill="${fill}" stroke="${c}" stroke-width="${w}" stroke-linejoin="miter"/>`;
const pol = (cx, cy, r, deg) => [cx + r * Math.cos(deg * Math.PI / 180), cy + r * Math.sin(deg * Math.PI / 180)];
/** 从圆心往外的一小段（r0 → r1），电极、夹具、刻度都用它 */
const spoke = (cx, cy, r0, r1, deg, c, w) => seg(...pol(cx, cy, r0, deg), ...pol(cx, cy, r1, deg), c, w);
/** 横放的胶囊罐 */
const capsule = (x0, y0, x1, y1, c, w, fill = 'none') => {
  const r = (y1 - y0) / 2;
  return `<path d="M${F3(x0 + r)} ${F3(y0)}H${F3(x1 - r)}A${F3(r)} ${F3(r)} 0 0 1 ${F3(x1 - r)} ${F3(y1)}H${F3(x0 + r)}A${F3(r)} ${F3(r)} 0 0 1 ${F3(x0 + r)} ${F3(y0)}Z" fill="${fill}" stroke="${c}" stroke-width="${w}"/>`;
};
/** 玻璃球、恒星左上的一道高光弧 */
const glint = (x, y, r) => `<path d="M${F3(x - r * 0.62)} ${F3(y - r * 0.25)}A${F3(r * 0.7)} ${F3(r * 0.7)} 0 0 1 ${F3(x - r * 0.15)} ${F3(y - r * 0.68)}" fill="none" stroke="${FINE}" stroke-width="${THIN}" stroke-linecap="round"/>`;
const innerShade = (x0, y0, x1, y1, t, hatch) => `<path d="M${F3(x1)} ${F3(y0)}V${F3(y1)}H${F3(x0)}L${F3(x0 + t)} ${F3(y1 - t)}H${F3(x1 - t)}V${F3(y0 + t)}Z" fill="url(#${hatch})"/>`;


// —— 斜线的用法：不表示光照。只用在两处：① 两个形体咬合、重叠、夹出来的那一块；② 把一个小形体整个填满。
// 三档深浅：`${hatch}-l` 疏而细（大面积的底）、`${hatch}` 中、`${hatch}-d` 密而粗（小而重的点睛）。图纸的 <defs> 里要有这三个图案 ——
let HID = '', UID = 0;
const circD = (x, y, r) => `M${F3(x - r)} ${F3(y)}A${F3(r)} ${F3(r)} 0 1 0 ${F3(x + r)} ${F3(y)}A${F3(r)} ${F3(r)} 0 1 0 ${F3(x - r)} ${F3(y)}Z`;
const polyD = (pts) => `M${pts.map(([x, y]) => `${F3(x)} ${F3(y)}`).join('L')}Z`;
const octD = (x, y, r, a0 = 22.5) => polyD([0, 1, 2, 3, 4, 5, 6, 7].map((i) => pol(x, y, r, a0 + i * 45)));
const tone = (d, t = '', extra = '') => `<path d="${d}" fill="url(#${HID}${t})"${extra}/>`;
const line = (d, c = FINE, w = MED) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="miter"/>`;
const solid = (d, c = FINE, w = MED) => `<path d="${d}" fill="${PAPER}" stroke="${c}" stroke-width="${w}" stroke-linejoin="miter"/>`;
/** 整个填满斜线的形体 */
const filled = (d, t = '', c = FINE, w = MED) => `<path d="${d}" fill="${PAPER}"/>` + tone(d, t) + line(d, c, w);
/** 两个圆之间的环带 */
const band = (x, y, r1, r2, t = '') => tone(circD(x, y, r1) + circD(x, y, r2), t, ' fill-rule="evenodd"');
const rpt = (px, py, x, y, deg) => { const a = deg * Math.PI / 180, dx = x - px, dy = y - py; return [px + dx * Math.cos(a) - dy * Math.sin(a), py + dx * Math.sin(a) + dy * Math.cos(a)]; };

export function factoryShape(kind0, cx, cy, w, h, o) {
  const { letter: mark, num, mini, text, tag, hidden, hatch, levels = 1 } = o;
  const kind = kind0 === 'generator' ? (o.sub ?? (w < 3 ? 'wind' : Math.abs(w - h) < 0.5 ? 'star' : 'thermal')) : kind0 === 'smelter' && mark === '罐' ? 'tank' : kind0;
  const label = (x, y, size, room) => (mark ? tag(x, y, mark, num, F3(Math.min(size, room / 1.9))) : '');
  const x0 = cx - w / 2, y0 = cy - h / 2, x1 = cx + w / 2, y1 = cy + h / 2;
  const d = rectD(x0, y0, x1, y1);
  if (mini) return `<path d="${d}" fill="${PAPER}" stroke="${FINE}" stroke-width="0.22"/>`;
  if (hidden) return `<path d="${d}" fill="none" stroke="${FAINT}" stroke-width="${MED}" stroke-dasharray="0.3 0.18"/>`;
  HID = hatch;
  let s = `<path d="${d}" fill="${PAPER}" stroke="${LINE}" stroke-width="${HEAVY}" stroke-linejoin="miter"/>`;
  const corner = (r) => (num ? text(F3(cx + r * 0.82), F3(cy + r * 0.78), num, 0.46, LINE, 600, ` stroke="${PAPER}" stroke-width="0.14" paint-order="stroke" stroke-linejoin="round"`) : '');

  if (kind === 'smelter') {
    // 熔炉：一只圆炉，里面一圈细线是炉口。不再画切角底座
    const r = w * 0.36;
    s += solid(circD(cx, cy, r)) + ring(cx, cy, r - 0.17, FAINT, THIN);
    const small = /^[a-z]$/.test(mark ?? '');
    return s + (mark ? (small ? tag(cx, cy - 0.09 * 0.92, mark, null, 0.92) : text(cx, cy, mark, 0.78, LINE, 500)) + corner(r) : '');
  }
  if (kind === 'assembler') {
    // 制造台两种样式：Mk.I、Mk.II、Mk.III 是切角机壳一圈线；重组式制造台（o.sub === 'advanced'）是正八边形机壳双线
    const oc = (q, cc) => polyD([[x0 + q + cc, y0 + q], [x1 - q - cc, y0 + q], [x1 - q, y0 + q + cc], [x1 - q, y1 - q - cc], [x1 - q - cc, y1 - q], [x0 + q + cc, y1 - q], [x0 + q, y1 - q - cc], [x0 + q, y0 + q + cc]]);
    const k = 0.28;
    if (o.sub === 'advanced') { const c = (w - 2 * k) / (2 + Math.SQRT2), n = 0.15; s += solid(oc(k, c)) + line(oc(k + n, c - n * 0.42), FAINT, THIN); }
    else s += solid(oc(k, 0.5));
    return s + label(cx, cy, 1.0, w - 1.24);
  }
  if (kind === 'lab') {
    // 研究站：四角方柱（密斜线）+ 圆罩，圆罩里一圈细线的六边核；标号和层数写在核里
    const q = w * 0.07, e = w / 2 - 0.2 - q, r = w * 0.3625;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) s += filled(rectD(cx + sx * e - q, cy + sy * e - q, cx + sx * e + q, cy + sy * e + q), '-d', FINE, THIN);
    s += solid(circD(cx, cy, r)) + line(polyD([0, 60, 120, 180, 240, 300].map((a) => pol(cx, cy, r, a))), FAINT, THIN);
    return s + label(cx, cy, 1.05, 2 * r - 0.9) + (levels > 1 ? text(cx, cy + r * 0.5, `×${levels}`, 0.36, FINE, 500) : '');
  }
  if (kind === 'collider') {
    // 粒子对撞机：三只圆盘排在一条轴线上、两两咬合；只留线，不填斜线
    const r = Math.min(h * 0.38, w * 0.185), bx = cx - 0.35, r2 = r * 0.66, r3 = r * 0.46;
    const xr = bx + r + r2 - 0.42, xl = bx - r - r3 + 0.32;
    for (const d2 of [circD(xl, cy, r3), circD(xr, cy, r2), circD(bx, cy, r)]) s += `<path d="${d2}" fill="${PAPER}"/>`;
    s += line(circD(xl, cy, r3)) + line(circD(xr, cy, r2)) + line(circD(bx, cy, r)) + ring(bx, cy, r * 0.7, FAINT, THIN);
    return s + label(bx, cy, 1.05, r * 1.3);
  }
  if (kind === 'chemical') {
    // 化工厂：尖头机身 + 一头的球罐（带一道高光）。标号直接写在机身上，不画舱室方框
    const r = Math.min(h * 0.36, w * 0.16), sx = x1 - 0.42 - r, hy0 = y0 + 0.42, hy1 = y1 - 0.46, bow = 0.9, hx0 = x0 + 0.4;
    s += poly([[hx0 + bow, hy0], [sx, hy0], [sx, hy1], [hx0 + bow, hy1], [hx0, cy + 0.3], [hx0, cy - 0.3]], FINE, MED, PAPER);
    s += ring(sx, cy, r, FINE, MED, PAPER) + glint(sx, cy, r);
    return s + (mark ? tag((hx0 + bow * 0.6 + sx - r) / 2, cy, mark, num, 0.95) : '');
  }
  if (kind === 'refinery') {
    // 原油精炼厂：长方外框，一头整个是半圆，里面只写标号。
    // 圆头只能放在没有分拣器的那一头：o.round 取 'bottom'（默认）、'top'、'left'、'right'、'none'；'none' 时两头都有分拣器，就画成普通长方
    const tall = h >= w, R = Math.min(w, h) / 2, round = o.round ?? (tall ? 'bottom' : 'right');
    const dd = round === 'bottom' ? `M${F3(x0)} ${F3(y0)}H${F3(x1)}V${F3(y1 - R)}A${F3(R)} ${F3(R)} 0 0 1 ${F3(x0)} ${F3(y1 - R)}Z`
      : round === 'top' ? `M${F3(x0)} ${F3(y1)}H${F3(x1)}V${F3(y0 + R)}A${F3(R)} ${F3(R)} 0 0 0 ${F3(x0)} ${F3(y0 + R)}Z`
      : round === 'right' ? `M${F3(x0)} ${F3(y0)}V${F3(y1)}H${F3(x1 - R)}A${F3(R)} ${F3(R)} 0 0 0 ${F3(x1 - R)} ${F3(y0)}Z`
      : round === 'left' ? `M${F3(x1)} ${F3(y0)}V${F3(y1)}H${F3(x0 + R)}A${F3(R)} ${F3(R)} 0 0 1 ${F3(x0 + R)} ${F3(y0)}Z` : d;
    return `<path d="${dd}" fill="${PAPER}" stroke="${LINE}" stroke-width="${HEAVY}" stroke-linejoin="miter"/>` + label(cx, cy, 1.0, Math.min(w, h) - 1.04);
  }
  if (kind === 'fractionator') {
    // 分馏塔（第二版）：切角塔身 + 斜伸的塔筒（填密斜线）+ 产物口三角
    const dir = (o.yaw ?? 90) > 180 ? -1 : 1, r = w * 0.35, dg = dir > 0 ? -135 : -45;
    s += filled(polyD([[cx + r - 0.2, cy - 0.18], [cx + r + 0.32, cy - 0.18], [cx + r + 0.32, cy + 0.18], [cx + r - 0.2, cy + 0.18]].map(([x, y]) => rpt(cx, cy, x, y, dg))), '-d');
    s += solid(octD(cx, cy, r));
    s += `<path d="M${F3(cx + dir * (r + 0.03))} ${F3(cy - 0.2)}L${F3(cx + dir * (w * 0.5 - 0.1))} ${F3(cy)}L${F3(cx + dir * (r + 0.03))} ${F3(cy + 0.2)}Z" fill="${FINE}"/>`;
    return s + (mark ? text(cx, cy, mark, 0.62, LINE, 500) + corner(r) : '');
  }
  if (kind === 'ejector') {
    // 电磁轨道弹射器：八角底座（疏斜线）上横着一门炮：尾部两根叉、方炮身（写标号）、长炮管
    const gx = cx - 0.4, hb = 0.52;
    s += filled(octD(cx - 0.2, cy, 1.68), '-l');
    for (const sy of [-1, 1]) s += solid(rectD(gx - 1.58, cy + sy * 0.31 - 0.15, gx - 1.1, cy + sy * 0.31 + 0.15));
    s += solid(rectD(gx + 1.1, cy - 0.24, x1 - 0.22, cy + 0.24)) + seg(gx + 1.35, cy, x1 - 0.42, cy, FAINT, THIN);
    s += solid(polyD([[gx - 1.15, cy - hb], [gx + 0.85, cy - hb], [gx + 1.15, cy - 0.3], [gx + 1.15, cy + 0.3], [gx + 0.85, cy + hb], [gx - 1.15, cy + hb]]));
    return s + label(gx, cy, 1.0, 2.1);
  }
  if (kind === 'silo') {
    // 垂直发射井：俯视的火箭（圆）夹在两座塔架（密斜线）之间，底下三只脚，正面那只最长
    const by = cy - 0.35, r = 1.35;
    for (const [a, len] of [[90, 3.7], [210, 3.5], [330, 3.5]]) s += solid(polyD([pol(cx, by, r - 0.2, a - 20), pol(cx, by, len, a - 5), pol(cx, by, len, a + 5), pol(cx, by, r - 0.2, a + 20)]));
    for (const sx of [-1, 1]) s += seg(cx + sx * 1.72, by, cx + sx * (r - 0.02), by, FINE, THIN) + filled(rectD(cx + sx * 2.0 - 0.28, by - 1.5, cx + sx * 2.0 + 0.28, by + 1.5), '-d');
    s += solid(circD(cx, by, r)) + ring(cx, by, r - 0.2, FAINT, THIN);
    return s + label(cx, by, 1.05, 2 * r - 0.5);
  }
  if (kind === 'receiver') {
    // 射线接收站：第一版的同心圆 + 第二版的伞骨。伞骨只画在外圈，内圈铺一层疏斜线
    const r = w * 0.43, r2 = r * 0.66, rh = 1.2;
    s += `<path d="${circD(cx, cy, r)}" fill="${PAPER}"/>` + band(cx, cy, r2, rh, '-l');
    for (let a = 15; a < 360; a += 30) s += spoke(cx, cy, r2, r, a, FINE, THIN);
    s += ring(cx, cy, r2, FINE, THIN) + line(circD(cx, cy, r)) + solid(circD(cx, cy, rh));
    return s + label(cx, cy, 1.1, 2 * rh - 0.3);
  }
  if (kind === 'exchanger') {
    // 能量枢纽（第一版）：四角立柱填满斜线，斜撑连到中间的蓄电器槽
    const p = 0.95, k = 0.3, c = 1.25, ch = 0.3;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const px = cx + sx * (w / 2 - k), py = cy + sy * (h / 2 - k);
      s += seg(px - sx * p, py - sy * p, cx + sx * (c - ch / 2), cy + sy * (c - ch / 2), FINE, THIN) + filled(rectD(Math.min(px, px - sx * p), Math.min(py, py - sy * p), Math.max(px, px - sx * p), Math.max(py, py - sy * p)));
    }
    s += solid(polyD([[cx - c + ch, cy - c], [cx + c - ch, cy - c], [cx + c, cy - c + ch], [cx + c, cy + c - ch], [cx + c - ch, cy + c], [cx - c + ch, cy + c], [cx - c, cy + c - ch], [cx - c, cy - c + ch]]));
    return s + label(cx, cy, 1.1, 2 * c - 0.3);
  }
  if (kind === 'solar') {
    // 太阳能板：田字格，对角两格铺疏斜线
    const k = 0.36, a0 = x0 + k, b0 = y0 + k, a1 = x1 - k, b1 = y1 - k;
    s += tone(rectD(a0, b0, cx, cy) + rectD(cx, cy, a1, b1), '-l') + seg(cx, b0, cx, b1, FAINT, THIN) + seg(a0, cy, a1, cy, FAINT, THIN) + line(rectD(a0, b0, a1, b1));
    return s;
  }
  if (kind === 'thermal') {
    // 火力发电厂（第二版）：机房 + 三级收口的喷口，一级比一级密
    const bx0 = x0 + 0.5, bx1 = cx + 0.5, by0 = y0 + 0.5, by1 = y1 - 0.5, m = (by0 + by1) / 2, st = (x1 - 0.5 - bx1) / 3;
    for (let i = 2; i >= 0; i--) s += filled(rectD(bx1 + i * st - 0.02, m - (0.78 - i * 0.2), bx1 + (i + 1) * st, m + (0.78 - i * 0.2)), ['-l', '', '-d'][i]);
    s += solid(rectD(bx0, by0, bx1, by1));
    return s + label((bx0 + bx1) / 2, m, 1.0, bx1 - bx0 - 0.5);
  }
  if (kind === 'fusion') {
    // 微型聚变发电站（第一版）：机箱 + 托卡马克环；环带填斜线，六道留白是线圈
    const r = Math.min(1.0, h * 0.33), px = x1 - 0.5 - r, bx1 = px - r - 0.3;
    s += line(rectD(x0 + 0.45, y0 + 0.5, bx1, y1 - 0.5), FINE, THIN);
    s += `<path d="${circD(px, cy, r)}" fill="${PAPER}"/>` + band(px, cy, r, r * 0.46);
    for (let a = 0; a < 360; a += 60) s += spoke(px, cy, r * 0.46, r, a, PAPER, 0.19);
    s += line(circD(px, cy, r)) + ring(px, cy, r * 0.46, FINE, THIN);
    return s + label((x0 + 0.45 + bx1) / 2, cy, 1.0, bx1 - x0 - 0.75);
  }
  if (kind === 'star') {
    // 人造恒星（第二版）：一颗球 + 两道交叉的环，两环交叠的那一块填斜线
    const r = w * 0.175, R = w * 0.4, id = `u${++UID}`;
    const el = (a, extra) => `<ellipse cx="${F3(cx)}" cy="${F3(cy)}" rx="${F3(R)}" ry="${F3(R * 0.5)}" transform="rotate(${a} ${F3(cx)} ${F3(cy)})" ${extra}></ellipse>`;
    s += `<clipPath id="${id}">${el(-32, '')}</clipPath><g clip-path="url(#${id})">${el(32, `fill="url(#${HID})"`)}</g>`;
    s += el(-32, `fill="none" stroke="${FINE}" stroke-width="${MED}"`) + el(32, `fill="none" stroke="${FINE}" stroke-width="${MED}"`) + solid(circD(cx, cy, r));
    return s + label(cx, cy, 1.1, 2 * r - 0.3);
  }
  if (kind === 'wind') {
    // 风力涡轮机：三片弯叶
    const r = Math.min(w, h) * 0.36;
    for (const a of [-90, 30, 150]) { const [tx, ty] = pol(cx, cy, r, a), [mx, my] = pol(cx, cy, r * 0.62, a - 48); s += `<path d="M${F3(cx)} ${F3(cy)}Q${F3(mx)} ${F3(my)} ${F3(tx)} ${F3(ty)}" fill="none" stroke="${FINE}" stroke-width="0.09" stroke-linecap="round"/>`; }
    return s + ring(cx, cy, 0.13, FINE, MED, PAPER);
  }
  if (kind === 'store') {
    if (w > h * 1.5) {
      // 大型储物仓（第二版）：箱体，两头的斜面铺疏斜线
      const k = 0.3, e = 0.5;
      s += tone(rectD(x0 + k, y0 + k, x0 + k + e, y1 - k) + rectD(x1 - k - e, y0 + k, x1 - k, y1 - k), '-l') + seg(x0 + k + e, y0 + k, x0 + k + e, y1 - k, FINE, THIN) + seg(x1 - k - e, y0 + k, x1 - k - e, y1 - k, FINE, THIN) + line(rectD(x0 + k, y0 + k, x1 - k, y1 - k));
      return s + (mark ? text(cx, cy, mark, 0.78, LINE, 500) : '');
    }
    // 小型储物仓（第一版）：四个包角
    const k = 0.36, a = 0.36;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const px = cx + sx * (w / 2 - k), py = cy + sy * (h / 2 - k); s += `<path d="M${F3(px - sx * a)} ${F3(py)}H${F3(px)}V${F3(py - sy * a)}" fill="none" stroke="${FINE}" stroke-width="${MED}" stroke-linejoin="miter"/>`; }
    return s + (mark ? text(cx, cy, mark, 0.78, LINE, 500) : '');
  }
  if (kind === 'tank') {
    // 储液罐（第二版）：横卧的圆筒，两头的罐盖填斜线，底下四只脚
    const bw = w * 0.36, bh = w * 0.3, cap = 0.34;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) s += line(rectD(cx + sx * (bw - 0.3) - 0.2, cy + sy * (bh + 0.16) - 0.12, cx + sx * (bw - 0.3) + 0.2, cy + sy * (bh + 0.16) + 0.12), FAINT, THIN);
    s += `<path d="${rectD(cx - bw, cy - bh, cx + bw, cy + bh)}" fill="${PAPER}"/>` + tone(rectD(cx - bw, cy - bh, cx - bw + cap, cy + bh) + rectD(cx + bw - cap, cy - bh, cx + bw, cy + bh)) + seg(cx - bw + cap, cy - bh, cx - bw + cap, cy + bh, FINE, THIN) + seg(cx + bw - cap, cy - bh, cx + bw - cap, cy + bh, FINE, THIN) + line(rectD(cx - bw, cy - bh, cx + bw, cy + bh));
    return s + (mark ? text(cx, cy, mark, 0.78, LINE, 500) : '');
  }
  return s + label(cx, cy, 1.0, w - 0.6);
}

/**
 * 物流站（终稿）：八角轮廓；中心塔是一个实心圆加一圈窄环，环里八道等分的短线；
 * 四角各一块五边形停机坪（只画线，不铺斜线），离外轮廓四面都留 0.18 格的缝（切角那条边也是），里角是直角；
 * 十二个站口画在实测的带子落点上：每边三个，横向 −1、0、+1，离站心 2 格（见 src/plan/stations.js 的 STATION_PORTS）。
 */
export function stationShape(x, y, label, { hatch, text, mini = false }) {
  const a = 3.4, b = 2.6;
  const o = `M${x - b} ${y - a}H${x + b}L${x + a} ${y - b}V${y + b}L${x + b} ${y + a}H${x - b}L${x - a} ${y + b}V${y - b}Z`;
  if (mini) return `<path d="${o}" fill="${PAPER}" stroke="${FINE}" stroke-width="0.25"/>`;
  HID = hatch;
  let s = `<path d="${o}" fill="${PAPER}" stroke="${LINE}" stroke-width="${HEAVY}"/>`;
  // 四角停机坪
  const g = 0.18, m = 1.55, e = a - g, c = 6.0 - g * Math.SQRT2;
  for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) s += solid(polyD([[m, m], [e, m], [e, c - e], [c - e, e], [m, e]].map(([u, v]) => [x + sx * u, y + sy * v])), FINE, THIN);
  // 十二个站口
  const q = 0.2;
  for (const i of [-1, 0, 1]) for (const [u, v] of [[i, -2], [i, 2], [-2, i], [2, i]]) s += box(x + u - q, y + v - q, x + u + q, y + v + q, FINE, THIN, PAPER);
  // 中心塔
  const r0 = 1.25, r1 = 1.52;
  s += `<path d="${circD(x, y, r1)}" fill="${PAPER}"/>`;
  for (let i = 0; i < 8; i++) s += spoke(x, y, r0, r1, 22.5 + i * 45, FINE, THIN);
  s += ring(x, y, r1, FINE, MED) + solid(circD(x, y, r0));
  return s + text(x, y, label, 1.05, LINE, 500);
}

/** 供电：电力感应塔是圈里一个点；卫星配电站是切角方座里一个点 */
export function powerShape(x, y, size) {
  if (size > 1) {
    const hs = size / 2 - 0.12, c = size * 0.17;
    return poly([[x - hs + c, y - hs], [x + hs - c, y - hs], [x + hs, y - hs + c], [x + hs, y + hs - c], [x + hs - c, y + hs], [x - hs + c, y + hs], [x - hs, y + hs - c], [x - hs, y - hs + c]], POWER, HEAVY, PAPER) + `<circle cx="${F3(x)}" cy="${F3(y)}" r="${F3(size * 0.075)}" fill="${POWER}"/>`;
  }
  return `<circle cx="${x}" cy="${y}" r="0.34" fill="${PAPER}" stroke="${POWER}" stroke-width="0.08"/><circle cx="${x}" cy="${y}" r="0.12" fill="${POWER}"/>`;
}

/** 带子上的小设备：集装机方框三道杠，分流器十字形；喷涂机是顺着带子的长机身（两头斜坡、中间药剂罐），dir 是带子的走向（0 横、90 竖） */
export function deviceShape(kind, x, y, dir = 0) {
  if (kind === 'piler') return box(x - 0.3, y - 0.3, x + 0.3, y + 0.3, LINE, MED, PAPER) + `<path d="M${F3(x - 0.17)} ${F3(y - 0.13)}h0.34M${F3(x - 0.17)} ${F3(y)}h0.34M${F3(x - 0.17)} ${F3(y + 0.13)}h0.34" stroke="${FINE}" stroke-width="0.045"/>`;
  if (kind === 'splitter') {
    // 四向分流器：十字形的底座（四边各一个口），中间一个方块
    const u = 0.38, v = 0.2;
    return poly([[x - v, y - u], [x + v, y - u], [x + v, y - v], [x + u, y - v], [x + u, y + v], [x + v, y + v], [x + v, y + u], [x - v, y + u], [x - v, y + v], [x - u, y + v], [x - u, y - v], [x - v, y - v]], LINE, MED, PAPER) + box(x - 0.1, y - 0.1, x + 0.1, y + 0.1, FINE, THIN);
  }
  const R = (u, v) => (dir % 180 ? [x + v, y + u] : [x + u, y + v]);
  return poly([R(-1.0, 0), R(-0.62, -0.36), R(0.62, -0.36), R(1.0, 0), R(0.62, 0.36), R(-0.62, 0.36)], LINE, MED, PAPER) + seg(...R(-0.62, -0.36), ...R(-0.62, 0.36), FINE, THIN) + seg(...R(0.62, -0.36), ...R(0.62, 0.36), FINE, THIN) + `<circle cx="${F3(x)}" cy="${F3(y)}" r="0.2" fill="${FINE}"/>`;
}
