// 建筑素材重画稿（v2 提案）。接口照 web/src/drawing.js：factoryShape(kind, cx, cy, w, h, o)、stationShape、powerShape、deviceShape。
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

// 阴影带宽 = 建筑高矮（格）：贴地的板子最窄，高塔最宽
const SHADE = { solar: 0.16, wind: 0.2, store: 0.22, smelter: 0.24, tank: 0.24, assembler: 0.3, fractionator: 0.3, chemical: 0.3, refinery: 0.3, thermal: 0.3, fusion: 0.3, receiver: 0.3, collider: 0.34, ejector: 0.34, exchanger: 0.4, star: 0.45, silo: 0.5 };

export function factoryShape(kind0, cx, cy, w, h, o) {
  const { letter: mark, num, mini, text, tag, hidden, hatch, levels = 1 } = o;
  // 旧代码里储液罐借用熔炉、几种发电机共用 generator：这里拆开（sub 由调用的地方给，不给就按尺寸猜）
  const kind = kind0 === 'generator' ? (o.sub ?? (w < 3 ? 'wind' : Math.abs(w - h) < 0.5 ? 'star' : 'thermal')) : kind0 === 'smelter' && mark === '罐' ? 'tank' : kind0;
  const label = (x, y, size, room) => (mark ? tag(x, y, mark, num, F3(Math.min(size, room / 1.9))) : '');
  const x0 = cx - w / 2, y0 = cy - h / 2, x1 = cx + w / 2, y1 = cy + h / 2;
  const d = rectD(x0, y0, x1, y1);
  if (mini) return `<path d="${d}" fill="${PAPER}" stroke="${FINE}" stroke-width="0.22"/>`;
  if (hidden) return `<path d="${d}" fill="none" stroke="${FAINT}" stroke-width="${MED}" stroke-dasharray="0.3 0.18"/>`;
  const t = kind === 'lab' ? Math.min(0.55, 0.28 + 0.04 * (levels - 1)) : SHADE[kind] ?? 0.3;
  let s = `<path d="${d}" fill="${PAPER}"/>` + `<path d="${d}" fill="none" stroke="${LINE}" stroke-width="${HEAVY}" stroke-linejoin="miter"/>`;
  const corner = (r) => (num ? text(F3(cx + r * 0.82), F3(cy + r * 0.78), num, 0.46, LINE, 600, ` stroke="${PAPER}" stroke-width="0.14" paint-order="stroke" stroke-linejoin="round"`) : '');

  if (kind === 'smelter') {
    const r = w * 0.31;
    s += ring(cx, cy, r, FINE, MED, PAPER);
    for (const a of [-150, -30, 90]) s += spoke(cx, cy, r + 0.02, r + 0.2, a, FINE, 0.11);
    const small = /^[a-z]$/.test(mark ?? '');
    return s + (mark ? (small ? tag(cx, cy - 0.09 * 0.92, mark, null, 0.92) : text(cx, cy, mark, 0.78, LINE, 500)) + corner(r) : '');
  }
  if (kind === 'tank') {
    const r = w * 0.37;
    for (const a of [45, 135, 225, 315]) s += spoke(cx, cy, r, r + 0.2, a, FINE, 0.13);
    s += ring(cx, cy, r, FINE, MED, PAPER) + ring(cx, cy, r - 0.15, FAINT, THIN);
    return s + (mark ? text(cx, cy, mark, 0.78, LINE, 500) : '');
  }
  if (kind === 'assembler') {
    const k = 0.42, c = 0.4;
    s += poly([[x0 + k + c, y0 + k], [x1 - k - c, y0 + k], [x1 - k, y0 + k + c], [x1 - k, y1 - k - c], [x1 - k - c, y1 - k], [x0 + k + c, y1 - k], [x0 + k, y1 - k - c], [x0 + k, y0 + k + c]], FINE, MED, PAPER);
    return s + label(cx, cy, 1.0, w - 2 * k - 0.2);
  }
  if (kind === 'lab') {
    const r = w * 0.365, k = 0.3;
    s += box(x0 + k, y0 + k, x1 - k, y1 - k, FAINT, THIN);
    s += poly([[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]], FINE, MED, PAPER);
    return s + label(cx, cy, 1.05, w * 0.5 - 0.1) + (levels > 1 ? text(cx, cy + r * 0.6, `×${levels}`, 0.4, FINE, 500) : '');
  }
  if (kind === 'collider') {
    const r = Math.min(h * 0.4, w * 0.2), ri = r * 0.68;
    const rx = x1 - 0.45 - r;
    const bx1 = rx - r - 0.35;
    s += box(x0 + 0.45, y0 + 0.5, bx1, y1 - 0.5, FAINT, THIN);
    s += seg(bx1, cy - 0.13, rx - r, cy - 0.13, FAINT, THIN) + seg(bx1, cy + 0.13, rx - r, cy + 0.13, FAINT, THIN);
    s += ring(rx, cy, r, FINE, MED, PAPER);
    for (let a = 15; a < 360; a += 30) s += spoke(rx, cy, ri, r, a, FAINT, THIN);
    s += ring(rx, cy, ri, FINE, MED) + ring(rx, cy, 0.3, FINE, THIN) + seg(rx - 0.52, cy, rx + 0.52, cy, FINE, THIN) + seg(rx, cy - 0.52, rx, cy + 0.52, FINE, THIN);
    return s + label((x0 + 0.45 + bx1) / 2, cy, 1.05, bx1 - x0 - 0.75);
  }
  if (kind === 'chemical') {
    const r = Math.min(h * 0.36, w * 0.16);
    const sx = x1 - 0.42 - r;
    const th = Math.min(1.0, h * 0.3), tx0 = x0 + 0.4, tx1 = x0 + Math.min(2.0, w * 0.27);
    const hx0 = tx1 + 0.35, hx1 = sx - r - 0.35;
    s += seg(tx1, cy - 0.1, hx0, cy - 0.1, FAINT, THIN) + seg(tx1, cy + 0.1, hx0, cy + 0.1, FAINT, THIN) + seg(hx1, cy - 0.1, sx - r, cy - 0.1, FAINT, THIN) + seg(hx1, cy + 0.1, sx - r, cy + 0.1, FAINT, THIN);
    s += capsule(tx0, cy - th / 2, tx1, cy + th / 2, FINE, MED, PAPER) + seg(tx0 + th / 2, cy - th / 2, tx0 + th / 2, cy + th / 2, FAINT, THIN) + seg(tx1 - th / 2, cy - th / 2, tx1 - th / 2, cy + th / 2, FAINT, THIN);
    s += box(hx0, y0 + 0.45, hx1, y1 - 0.45, FINE, THIN);
    s += ring(sx, cy, r, FINE, MED, PAPER) + glint(sx, cy, r);
    return s + label((hx0 + hx1) / 2, cy, 0.95, hx1 - hx0 - 0.2);
  }
  if (kind === 'refinery') {
    const cr = Math.min(0.42, w * 0.16), ty = y0 + 0.5 + cr, by = y1 - 0.62;
    const lx = x0 + 0.3, pl = cx - cr - 0.14;
    s += `<path d="M${F3(pl)} ${F3(ty)}H${F3(lx)}V${F3(by)}H${F3(x0 + 0.6)}" fill="none" stroke="${FAINT}" stroke-width="${THIN}" stroke-linejoin="miter"/>`;
    for (const sx of [-1, 1]) {
      const px = cx + sx * (cr + 0.14);
      s += ring(px, ty, cr, FINE, MED, PAPER) + ring(px, ty, cr * 0.42, FAINT, THIN);
    }
    s += capsule(x0 + 0.5, by - 0.36, x1 - 0.48, by + 0.36, FINE, MED, PAPER) + seg(x0 + 0.86, by - 0.36, x0 + 0.86, by + 0.36, FAINT, THIN) + seg(x1 - 0.84, by - 0.36, x1 - 0.84, by + 0.36, FAINT, THIN);
    return s + label(cx, cy, 1.0, w - 1.04);
  }
  if (kind === 'fractionator') {
    const dir = (o.yaw ?? 90) > 180 ? -1 : 1, r = w * 0.34;
    s += ring(cx, cy, r, FINE, MED, PAPER) + ring(cx, cy, r - 0.17, FAINT, THIN) + `<path d="M${F3(cx + dir * (r + 0.05))} ${F3(cy - 0.2)}L${F3(cx + dir * (w * 0.5 - 0.1))} ${F3(cy)}L${F3(cx + dir * (r + 0.05))} ${F3(cy + 0.2)}Z" fill="${FINE}"/>`;
    return s + (mark ? text(cx, cy, mark, 0.62, LINE, 500) + corner(r) : '');
  }
  if (kind === 'ejector') {
    // 电磁轨道弹射器：转台 + 一根伸出去的轨道炮管
    const r = w * 0.27, tx = cx - w * 0.115, ty = cy + w * 0.115, bw = 0.25, L = w * 0.66;
    const rot = ` transform="rotate(-45 ${F3(tx)} ${F3(ty)})"`;
    // 炮管沿右上 45° 伸出去：在转台坐标里朝右画，再整体转过去
    s += `<g${rot}>${box(tx + r - 0.05, ty - bw, tx + L, ty + bw, FINE, MED, PAPER)}${seg(tx + r, ty, tx + L - 0.16, ty, FAINT, THIN)}${seg(tx + L, ty - bw - 0.14, tx + L, ty + bw + 0.14, FINE, 0.1)}</g>`;
    s += ring(cx - w * 0.115, ty, r, FINE, MED, PAPER) + ring(tx, ty, r - 0.17, FAINT, THIN);
    return s + label(tx, ty, 1.0, 2 * r - 0.45);
  }
  if (kind === 'silo') {
    const r = Math.min(w, h) * 0.39;
    for (const a of [45, 135, 225, 315]) s += spoke(cx, cy, r, r + 0.5, a, FINE, 0.26);
    s += ring(cx, cy, r, FINE, MED, PAPER) + ring(cx, cy, r * 0.78, FAINT, THIN);
    s += seg(cx, cy - r * 0.78, cx, cy - 0.8, FAINT, THIN) + seg(cx, cy + 0.8, cx, cy + r * 0.78, FAINT, THIN);
    return s + label(cx, cy, 1.1, r * 1.3);
  }
  if (kind === 'receiver') {
    const r = w * 0.44, rh = 1.2;
    s += ring(cx, cy, r, FINE, MED, PAPER) + ring(cx, cy, r * 0.8, FAINT, THIN) + ring(cx, cy, r * 0.6, FAINT, THIN);
    s += seg(cx - 0.11, cy - r, cx - 0.11, cy - rh, FINE, THIN) + seg(cx + 0.11, cy - r, cx + 0.11, cy - rh, FINE, THIN);
    s += ring(cx, cy, rh, FINE, MED, PAPER);
    return s + label(cx, cy, 1.1, 2 * rh - 0.3);
  }
  if (kind === 'exchanger') {
    const p = 0.95, k = 0.3, c = 1.25, ch = 0.3;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const px = cx + sx * (w / 2 - k), py = cy + sy * (h / 2 - k);
      s += seg(px - sx * p, py - sy * p, cx + sx * (c - ch / 2), cy + sy * (c - ch / 2), FAINT, THIN) + box(Math.min(px, px - sx * p), Math.min(py, py - sy * p), Math.max(px, px - sx * p), Math.max(py, py - sy * p), FINE, MED, PAPER);
    }
    s += poly([[cx - c + ch, cy - c], [cx + c - ch, cy - c], [cx + c, cy - c + ch], [cx + c, cy + c - ch], [cx + c - ch, cy + c], [cx - c + ch, cy + c], [cx - c, cy + c - ch], [cx - c, cy - c + ch]], FINE, MED, PAPER);
    return s + label(cx, cy, 1.1, 2 * c - 0.3);
  }
  if (kind === 'solar') {
    // 太阳能板：板框 + 3 × 2 的电池格
    const k = 0.34;
    s += seg(cx - (w - 2 * k) / 6, y0 + k, cx - (w - 2 * k) / 6, y1 - k, FAINT, THIN) + seg(cx + (w - 2 * k) / 6, y0 + k, cx + (w - 2 * k) / 6, y1 - k, FAINT, THIN) + seg(x0 + k, cy, x1 - k, cy, FAINT, THIN);
    s += box(x0 + k, y0 + k, x1 - k, y1 - k, FINE, MED);
    return s;
  }
  if (kind === 'thermal') {
    const fx0 = x0 + 0.42, fx1 = x0 + 1.72, r = 0.4, px = x1 - 0.5 - r;
    s += box(fx0, y0 + 0.45, fx1, y1 - 0.5, FINE, THIN);
    for (let i = 1; i < 5; i++) s += seg(fx0 + (fx1 - fx0) * i / 5, y0 + 0.45, fx0 + (fx1 - fx0) * i / 5, y1 - 0.5, FAINT, THIN);
    for (const sy of [-1, 1]) s += ring(px, cy + sy * 0.56, r, FINE, MED, PAPER) + ring(px, cy + sy * 0.56, r * 0.45, FAINT, THIN);
    return s + label((fx1 + px - r) / 2, cy, 1.0, px - r - fx1 - 0.4);
  }
  if (kind === 'fusion') {
    const r = Math.min(1.0, h * 0.33), px = x1 - 0.5 - r, bx1 = px - r - 0.3;
    s += box(x0 + 0.42, y0 + 0.45, bx1, y1 - 0.5, FAINT, THIN) + seg(bx1, cy - 0.1, px - r, cy - 0.1, FAINT, THIN) + seg(bx1, cy + 0.1, px - r, cy + 0.1, FAINT, THIN);
    s += ring(px, cy, r, FINE, MED, PAPER);
    for (let a = 0; a < 360; a += 60) s += spoke(px, cy, r * 0.46, r, a, FINE, 0.1);
    s += ring(px, cy, r * 0.46, FINE, THIN);
    return s + label((x0 + 0.42 + bx1) / 2, cy, 1.0, bx1 - x0 - 0.7);
  }
  if (kind === 'star') {
    const r = w * 0.22, rc = w * 0.375;
    for (const a of [0, 90, 180, 270]) s += spoke(cx, cy, rc, rc + 0.42, a, FINE, 0.3);
    s += ring(cx, cy, rc, FINE, THIN);
    for (let a = 0; a < 360; a += 22.5) s += spoke(cx, cy, r + 0.24, r + 0.5, a, FINE, THIN);
    s += ring(cx, cy, r, FINE, MED, PAPER) + glint(cx, cy, r);
    return s + label(cx, cy, 1.1, 2 * r - 0.4);
  }
  if (kind === 'wind') {
    const r = Math.min(w, h) * 0.36;
    s += ring(cx, cy, r, FAINT, THIN, 'none', ' stroke-dasharray="0.1 0.09"');
    for (const a of [-90, 30, 150]) {
      const [tx, ty] = pol(cx, cy, r, a), [lx, ly] = pol(cx, cy, 0.1, a + 90), [rx, ry] = pol(cx, cy, 0.1, a - 90);
      s += poly([[rx, ry], [tx, ty], [lx, ly]], FINE, THIN, PAPER);
    }
    s += ring(cx, cy, 0.13, FINE, MED, PAPER);
    return s;
  }
  if (kind === 'store') {
    const k = 0.36, a = 0.36;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const px = cx + sx * (w / 2 - k), py = cy + sy * (h / 2 - k);
      s += `<path d="M${F3(px - sx * a)} ${F3(py)}H${F3(px)}V${F3(py - sy * a)}" fill="none" stroke="${FINE}" stroke-width="${MED}" stroke-linejoin="miter"/>`;
    }
    if (w > h * 1.5) s += seg(cx, y0 + k - 0.03, cx, y0 + k + 0.26, FINE, MED) + seg(cx, y1 - k - 0.26, cx, y1 - k + 0.03, FINE, MED);
    return s + (mark ? (w > h * 1.5 ? text(cx, cy, mark, 0.78, LINE, 500, ` stroke="${PAPER}" stroke-width="0.14" paint-order="stroke"`) : text(cx, cy, mark, 0.78, LINE, 500)) : '');
  }
  return s + label(cx, cy, 1.0, w - 0.6);
}

/** 物流站：八角轮廓 + 塔顶圆盘（放射状面板），四边各三个站口（横向在中心 −1、0、+1，照 stations.js 的 STATION_PORTS）画成小缺口 */
export function stationShape(x, y, label, { hatch, text, mini = false }) {
  const a = 3.4, b = 2.6, t = 0.45;
  const o = `M${x - b} ${y - a}H${x + b}L${x + a} ${y - b}V${y + b}L${x + b} ${y + a}H${x - b}L${x - a} ${y + b}V${y - b}Z`;
  if (mini) return `<path d="${o}" fill="${PAPER}" stroke="${FINE}" stroke-width="0.25"/>`;
  const m = a + b - t * Math.SQRT2;
  const P = [[a, -b], [a, b], [b, a], [-b, a], [-b + t, a - t], [m - (a - t), a - t], [a - t, m - (a - t)], [a - t, -b + t]];
  let s = `<path d="${o}" fill="${PAPER}"/>`;
  // 站口：贴着轮廓里侧的小方口（压在阴影上的也照画，口子是通的）
  for (const k of [-1, 0, 1]) {
    s += box(x + k - 0.26, y - a, x + k + 0.26, y - a + 0.34, FINE, THIN, PAPER) + box(x + k - 0.26, y + a - 0.34, x + k + 0.26, y + a, FINE, THIN, PAPER);
    s += box(x - a, y + k - 0.26, x - a + 0.34, y + k + 0.26, FINE, THIN, PAPER) + box(x + a - 0.34, y + k - 0.26, x + a, y + k + 0.26, FINE, THIN, PAPER);
  }
  s += `<path d="${o}" fill="none" stroke="${LINE}" stroke-width="${HEAVY}"/>`;
  for (const ang of [45, 135, 225, 315]) s += spoke(x, y, 1.3, 2.3, ang, FAINT, THIN);
  s += ring(x, y, 2.3, FINE, THIN) + ring(x, y, 1.3, FINE, MED, PAPER);
  return s + text(x, y, label, 1.05, LINE, 500);
}

/** 供电：电力感应塔是塔顶那只圆环（圈里一个点）；卫星配电站是切角方座带方槽。都不铺黄色底 */
export function powerShape(x, y, size) {
  if (size > 1) {
    const hs = size / 2 - 0.1, r = size * 0.24;
    let s = `<path d="${rectD(x - hs, y - hs, x + hs, y + hs)}" fill="${PAPER}" stroke="${POWER}" stroke-width="${HEAVY}" stroke-linejoin="miter"/>`;
    for (const a of [0, 90, 180, 270]) s += spoke(x, y, r, hs - 0.2, a, POWER, 0.07);
    return s + ring(x, y, r, POWER, 0.07, PAPER) + `<circle cx="${F3(x)}" cy="${F3(y)}" r="${F3(size * 0.075)}" fill="${POWER}"/>`;
  }
  return `<circle cx="${x}" cy="${y}" r="0.34" fill="${PAPER}" stroke="${POWER}" stroke-width="0.08"/><circle cx="${x}" cy="${y}" r="0.12" fill="${POWER}"/>`;
}

/** 带子上的小设备：三种轮廓不一样（缩到几个像素也分得开）：集装机方框三道杠，分流器十字形，喷涂机菱形带喷嘴点 */
export function deviceShape(kind, x, y) {
  if (kind === 'piler') return box(x - 0.3, y - 0.3, x + 0.3, y + 0.3, LINE, MED, PAPER) + `<path d="M${F3(x - 0.17)} ${F3(y - 0.13)}h0.34M${F3(x - 0.17)} ${F3(y)}h0.34M${F3(x - 0.17)} ${F3(y + 0.13)}h0.34" stroke="${FINE}" stroke-width="0.045"/>`;
  if (kind === 'splitter') return box(x - 0.34, y - 0.34, x + 0.34, y + 0.34, LINE, MED, PAPER) + `<path d="M${F3(x)} ${F3(y - 0.34)}V${F3(y + 0.34)}M${F3(x - 0.34)} ${F3(y)}H${F3(x + 0.34)}" stroke="${FINE}" stroke-width="0.045"/>`;
  return poly([[x, y - 0.36], [x + 0.36, y], [x, y + 0.36], [x - 0.36, y]], LINE, MED, PAPER) + `<circle cx="${F3(x)}" cy="${F3(y)}" r="0.085" fill="${FINE}"/>`;
}
