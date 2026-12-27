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
    // 熔炉：方座上一只圆炉，顶上一圈炉盖。俯视就是两道同心圆
    const r = w * 0.31;
    s += ring(cx, cy, r + 0.15, FAINT, THIN) + ring(cx, cy, r, FINE, MED, PAPER);
    const small = /^[a-z]$/.test(mark ?? '');
    return s + (mark ? (small ? tag(cx, cy - 0.09 * 0.92, mark, null, 0.92) : text(cx, cy, mark, 0.78, LINE, 500)) + corner(r) : '');
  }
  if (kind === 'tank') {
    // 储液罐：横卧的圆筒（两头是罐盖，中间一段玻璃），底下四只脚
    const bw = w * 0.36, bh = w * 0.3, cap = 0.34;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) s += box(cx + sx * (bw - 0.3) - 0.2, cy + sy * (bh + 0.16) - 0.12, cx + sx * (bw - 0.3) + 0.2, cy + sy * (bh + 0.16) + 0.12, FAINT, THIN, PAPER);
    s += box(cx - bw, cy - bh, cx + bw, cy + bh, FINE, MED, PAPER) + seg(cx - bw + cap, cy - bh, cx - bw + cap, cy + bh, FINE, THIN) + seg(cx + bw - cap, cy - bh, cx + bw - cap, cy + bh, FINE, THIN);
    return s + (mark ? text(cx, cy, mark, 0.78, LINE, 500) : '');
  }
  if (kind === 'assembler') {
    // 制造台：平顶台面架在左右两根长梁上（俯视像「工」字横过来），梁的两头是支脚
    const k = 0.34, rw = 0.28, pk = 0.6;
    for (const sx of [-1, 1]) {
      const rx = cx + sx * (w / 2 - k - rw / 2);
      s += box(rx - rw / 2, y0 + k, rx + rw / 2, y1 - k, FINE, MED, PAPER) + seg(rx - rw / 2, y0 + k + 0.34, rx + rw / 2, y0 + k + 0.34, FAINT, THIN) + seg(rx - rw / 2, y1 - k - 0.34, rx + rw / 2, y1 - k - 0.34, FAINT, THIN);
    }
    s += box(x0 + k + rw - 0.02, y0 + pk, x1 - k - rw + 0.02, y1 - pk, FINE, MED, PAPER);
    return s + label(cx, cy, 1.0, w - 2 * (k + rw) - 0.1);
  }
  if (kind === 'lab') {
    // 研究站：方平台，四角立柱，四条斜臂托着中间的多面体矩阵核（六边形）
    const r = w * 0.3, k = 0.3, q = 0.2;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const px = cx + sx * (w / 2 - k - q), py = cy + sy * (h / 2 - k - q);
      s += seg(px, py, cx + sx * r * 0.6, cy + sy * r * 0.6, FINE, MED) + box(px - q, py - q, px + q, py + q, FINE, THIN, PAPER);
    }
    s += poly([0, 60, 120, 180, 240, 300].map((a) => pol(cx, cy, r, a)), FINE, MED, PAPER);
    return s + label(cx, cy, 1.05, w * 0.5 - 0.1) + (levels > 1 ? text(cx, cy + r * 0.62, `×${levels}`, 0.36, FINE, 500) : '');
  }
  if (kind === 'collider') {
    // 粒子对撞机：立柱顶着的大圆盘（盘面一圈刻度），旁边一大一小两只副盘，底下是圆角的底板
    const r = Math.min(h * 0.38, w * 0.19), bx = cx - w * 0.07, r2 = r * 0.58, sx = x1 - 0.55 - r2, r3 = r * 0.34, tx = x0 + 0.6 + r3;
    s += `<rect x="${F3(x0 + 0.4)}" y="${F3(y0 + 0.45)}" width="${F3(w - 0.85)}" height="${F3(h - 0.95)}" rx="0.7" fill="none" stroke="${FAINT}" stroke-width="${THIN}"/>`;
    s += ring(tx, cy - h * 0.14, r3, FINE, MED, PAPER) + ring(tx, cy - h * 0.14, r3 * 0.5, FAINT, THIN);
    s += ring(sx, cy + h * 0.1, r2, FINE, MED, PAPER);
    for (let a = 0; a < 360; a += 30) s += spoke(sx, cy + h * 0.1, r2 * 0.55, r2 * 0.8, a, FAINT, THIN);
    s += ring(sx, cy + h * 0.1, r2 * 0.55, FAINT, THIN);
    s += ring(bx, cy, r, FINE, MED, PAPER);
    for (let a = 0; a < 360; a += 20) s += spoke(bx, cy, r * 0.74, r * 0.9, a, FAINT, THIN);
    s += ring(bx, cy, r * 0.74, FINE, THIN);
    return s + label(bx, cy, 1.05, r * 1.35);
  }
  if (kind === 'chemical') {
    // 化工厂：船形机身（一头收尖），中间是舱室，另一头顶着一只大球罐
    const r = Math.min(h * 0.36, w * 0.16);
    const sx = x1 - 0.42 - r;
    const hy0 = y0 + 0.42, hy1 = y1 - 0.46, bow = 0.9, hx0 = x0 + 0.4;
    s += poly([[hx0 + bow, hy0], [sx, hy0], [sx, hy1], [hx0 + bow, hy1], [hx0, cy + 0.3], [hx0, cy - 0.3]], FINE, MED, PAPER);
    const c0 = hx0 + bow + 0.35, c1 = sx - r - 0.3;
    s += box(c0, hy0 + 0.2, c1, hy1 - 0.2, FINE, THIN) + seg(hx0 + bow, hy0, hx0 + bow, hy1, FAINT, THIN);
    s += ring(sx, cy, r, FINE, MED, PAPER) + glint(sx, cy, r);
    return s + label((c0 + c1) / 2, cy, 0.95, c1 - c0 - 0.2);
  }
  if (kind === 'refinery') {
    // 原油精炼厂：一头两只并排的立罐，另一头是塔楼（带天线），管子沿边连过去
    const cr = Math.min(0.42, w * 0.16), ty = y0 + 0.5 + cr, bt = y1 - 1.72, bb = y1 - 0.5;
    const lx = x0 + 0.3, pl = cx - cr - 0.14;
    s += `<path d="M${F3(pl)} ${F3(ty)}H${F3(lx)}V${F3((bt + bb) / 2)}H${F3(x0 + 0.5)}" fill="none" stroke="${FAINT}" stroke-width="${THIN}" stroke-linejoin="miter"/>`;
    for (const sx of [-1, 1]) {
      const px = cx + sx * (cr + 0.14);
      s += ring(px, ty, cr, FINE, MED, PAPER) + ring(px, ty, cr * 0.42, FAINT, THIN);
    }
    s += box(x0 + 0.5, bt, x1 - 0.5, bb, FINE, MED, PAPER) + box(x0 + 0.72, bt + 0.22, x1 - 0.72, bb - 0.22, FAINT, THIN) + `<circle cx="${F3(x1 - 0.95)}" cy="${F3(bt + 0.45)}" r="0.08" fill="${FINE}"/>`;
    return s + label(cx, (ty + cr + bt) / 2, 1.0, w - 1.04);
  }
  if (kind === 'fractionator') {
    // 分馏塔：方座上的塔身（切角方）+ 斜伸出去的塔筒，小三角指向产物口
    const dir = (o.yaw ?? 90) > 180 ? -1 : 1, r = w * 0.34;
    s += `<g transform="rotate(${dir > 0 ? -135 : -45} ${F3(cx)} ${F3(cy)})">${box(cx + r - 0.2, cy - 0.17, cx + r + 0.3, cy + 0.17, FINE, MED, PAPER)}</g>`;
    s += poly([22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5].map((a) => pol(cx, cy, r + 0.04, a)), FINE, MED, PAPER);
    s += `<path d="M${F3(cx + dir * (r + 0.05))} ${F3(cy - 0.2)}L${F3(cx + dir * (w * 0.5 - 0.1))} ${F3(cy)}L${F3(cx + dir * (r + 0.05))} ${F3(cy + 0.2)}Z" fill="${FINE}"/>`;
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
    // 垂直发射井：中间井口，周围几片高耸的塔板，机身是带折角的船形，正面伸出一根长尖
    const r = 1.5, by = cy - 0.3;
    s += poly([[-3.6, 1.1], [-3.0, -1.9], [-0.7, -2.85], [2.3, -2.4], [3.6, -0.7], [3.3, 1.5], [0.6, 2.5], [-2.1, 2.3]].map(([u, v]) => [cx + u, by + v]), FAINT, THIN);
    s += poly([pol(cx, by, r - 0.1, 38), pol(cx, by, r + 2.75, 52), pol(cx, by, r - 0.1, 66)], FINE, MED, PAPER);
    for (const [a, len] of [[180, 2.0], [-62, 1.6], [-8, 1.15]]) {
      const [px, py] = pol(cx, by, r + 0.48, a);
      s += `<g transform="rotate(${a + 90} ${F3(px)} ${F3(py)})">${box(px - len / 2, py - 0.17, px + len / 2, py + 0.17, FINE, MED, PAPER)}</g>`;
    }
    s += ring(cx, by, r, FINE, MED, PAPER) + ring(cx, by, r - 0.2, FAINT, THIN);
    return s + label(cx, by, 1.1, 2 * r - 0.55);
  }
  if (kind === 'receiver') {
    // 射线接收站：伞面一样的锅盖，十二根伞骨，中间是馈源
    const r = w * 0.44, rh = 1.2;
    s += ring(cx, cy, r, FINE, MED, PAPER);
    for (let a = 15; a < 360; a += 30) s += spoke(cx, cy, rh, r, a, FINE, THIN);
    s += ring(cx, cy, rh, FINE, MED, PAPER);
    return s + label(cx, cy, 1.1, 2 * rh - 0.3);
  }
  if (kind === 'exchanger') {
    // 能量枢纽：中间的塔身 + 四只朝外的尖爪
    const c = 1.3;
    for (const a of [45, 135, 225, 315]) s += poly([pol(cx, cy, c - 0.1, a - 24), pol(cx, cy, Math.min(w, h) * 0.47, a), pol(cx, cy, c - 0.1, a + 24)], FINE, MED, PAPER);
    s += ring(cx, cy, c, FINE, MED, PAPER) + ring(cx, cy, c - 0.2, FAINT, THIN);
    return s + label(cx, cy, 1.1, 2 * c - 0.5);
  }
  if (kind === 'solar') {
    // 太阳能板：板框 + 3 × 2 的电池格
    const k = 0.34;
    s += seg(cx - (w - 2 * k) / 6, y0 + k, cx - (w - 2 * k) / 6, y1 - k, FAINT, THIN) + seg(cx + (w - 2 * k) / 6, y0 + k, cx + (w - 2 * k) / 6, y1 - k, FAINT, THIN) + seg(x0 + k, cy, x1 - k, cy, FAINT, THIN);
    s += box(x0 + k, y0 + k, x1 - k, y1 - k, FINE, MED);
    return s;
  }
  if (kind === 'thermal') {
    // 火力发电厂：机房 + 横卧的汽轮机筒，三级收口的喷口朝外
    const bx0 = x0 + 0.5, bx1 = cx + 0.5, by0 = y0 + 0.5, by1 = y1 - 0.55, m = (by0 + by1) / 2, st = (x1 - 0.5 - bx1) / 3;
    for (let i = 2; i >= 0; i--) s += box(bx1 + i * st - 0.02, m - (0.78 - i * 0.2), bx1 + (i + 1) * st, m + (0.78 - i * 0.2), FINE, MED, PAPER);
    s += box(bx0, by0, bx1, by1, FINE, MED, PAPER) + seg(bx0 + 0.3, by0, bx0 + 0.3, by1, FAINT, THIN);
    return s + label((bx0 + 0.3 + bx1) / 2, m, 1.0, bx1 - bx0 - 0.5);
  }
  if (kind === 'fusion') {
    // 微型聚变发电站：机房（一侧一排散热片）+ 长反应筒，筒口是圆头
    const bx0 = x0 + 0.5, bx1 = cx + 0.2, by0 = y0 + 0.5, by1 = y1 - 0.55, m = (by0 + by1) / 2, ex = x1 - 0.5, rr = 0.52;
    s += `<path d="M${F3(bx1 - 0.02)} ${F3(m - rr)}H${F3(ex - rr)}A${rr} ${rr} 0 0 1 ${F3(ex - rr)} ${F3(m + rr)}H${F3(bx1 - 0.02)}Z" fill="${PAPER}" stroke="${FINE}" stroke-width="${MED}"/>`;
    s += box(bx1 - 0.02, m - 0.74, bx1 + 0.5, m + 0.74, FINE, MED, PAPER) + seg(bx1 + 0.95, m - rr, bx1 + 0.95, m + rr, FAINT, THIN) + seg(bx1 + 1.2, m - rr, bx1 + 1.2, m + rr, FAINT, THIN);
    s += box(bx0, by0, bx1, by1, FINE, MED, PAPER);
    for (let i = 0; i < 5; i++) s += seg(bx0 + 0.25 + i * 0.2, by0, bx0 + 0.25 + i * 0.2, by0 + 0.5, FAINT, THIN);
    s += seg(bx0, by0 + 0.5, bx0 + 1.3, by0 + 0.5, FAINT, THIN) + seg(bx0 + 1.3, by0, bx0 + 1.3, by0 + 0.5, FAINT, THIN);
    return s + label((bx0 + bx1) / 2, m + 0.2, 0.95, bx1 - bx0 - 0.3);
  }
  if (kind === 'star') {
    // 人造恒星：中间一颗球，外面套着几道倾斜的环（陀螺仪的样子）
    const r = w * 0.2, R = w * 0.4;
    s += ring(cx, cy, R, FAINT, THIN);
    for (const a of [-32, 32]) s += `<ellipse cx="${F3(cx)}" cy="${F3(cy)}" rx="${F3(R)}" ry="${F3(R * 0.42)}" transform="rotate(${a} ${F3(cx)} ${F3(cy)})" fill="none" stroke="${FINE}" stroke-width="${MED}"></ellipse>`;
    s += ring(cx, cy, r, FINE, MED, PAPER) + glint(cx, cy, r);
    return s + label(cx, cy, 1.1, 2 * r - 0.3);
  }
  if (kind === 'wind') {
    // 风力涡轮机：三片弯叶绕着立轴（风车形）
    const r = Math.min(w, h) * 0.36;
    s += ring(cx, cy, r, FAINT, THIN, 'none', ' stroke-dasharray="0.1 0.09"');
    for (const a of [-90, 30, 150]) {
      const [tx, ty] = pol(cx, cy, r, a), [mx, my] = pol(cx, cy, r * 0.62, a - 48);
      s += `<path d="M${F3(cx)} ${F3(cy)}Q${F3(mx)} ${F3(my)} ${F3(tx)} ${F3(ty)}" fill="none" stroke="${FINE}" stroke-width="0.09" stroke-linecap="round"/>`;
    }
    s += ring(cx, cy, 0.13, FINE, MED, PAPER);
    return s;
  }
  if (kind === 'store') {
    // 储物仓：箱体，两头是斜面（俯视是箱体里靠两端各一道折线），顶面留给「仓」字
    const big = w > h * 1.5, k = 0.3, e = big ? 0.5 : 0.26;
    s += box(x0 + k, y0 + k, x1 - k, y1 - k, FINE, MED);
    s += seg(x0 + k + e, y0 + k, x0 + k + e, y1 - k, FINE, THIN) + seg(x1 - k - e, y0 + k, x1 - k - e, y1 - k, FINE, THIN);
    if (big) for (const sx of [-1, 1]) s += seg(cx + sx * (w / 2 - k - e / 2), cy - 0.22, cx + sx * (w / 2 - k - e / 2), cy + 0.22, FAINT, 0.09);
    return s + (mark ? text(cx, cy, mark, 0.78, LINE, 500) : '');
  }
  return s + label(cx, cy, 1.0, w - 0.6);
}

/** 物流站：八角轮廓 + 塔顶圆盘（放射状面板），四边各三个站口（中心 ±2、0，实测位置）画成小缺口 */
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
  // 顶上的大圆盘：外圈十块放射状的停机面板，里圈是塔顶
  for (let ang = 0; ang < 360; ang += 36) s += spoke(x, y, 1.85, 2.8, ang, FINE, THIN);
  s += ring(x, y, 2.8, FINE, MED) + ring(x, y, 1.85, FINE, THIN) + ring(x, y, 1.3, FINE, MED, PAPER);
  return s + text(x, y, label, 1.05, LINE, 500);
}

/** 供电：电力感应塔是塔顶那只圆环（圈里一个点）；卫星配电站是切角方座带方槽。都不铺黄色底 */
export function powerShape(x, y, size) {
  if (size > 1) {
    // 卫星配电站：切角的方座，四边各鼓出一块，中间一个方槽
    const hs = size / 2 - 0.12, c = size * 0.17, q = size * 0.2;
    return poly([[x - hs + c, y - hs], [x + hs - c, y - hs], [x + hs, y - hs + c], [x + hs, y + hs - c], [x + hs - c, y + hs], [x - hs + c, y + hs], [x - hs, y + hs - c], [x - hs, y - hs + c]], POWER, HEAVY, PAPER)
      + box(x - q, y - q, x + q, y + q, POWER, 0.06) + `<circle cx="${F3(x)}" cy="${F3(y)}" r="${F3(size * 0.06)}" fill="${POWER}"/>`;
  }
  return `<circle cx="${x}" cy="${y}" r="0.34" fill="${PAPER}" stroke="${POWER}" stroke-width="0.08"/><circle cx="${x}" cy="${y}" r="0.12" fill="${POWER}"/>`;
}

/** 带子上的小设备：三种轮廓不一样（缩到几个像素也分得开）：集装机方框三道杠，分流器十字形，喷涂机菱形带喷嘴点 */
export function deviceShape(kind, x, y) {
  if (kind === 'piler') return box(x - 0.3, y - 0.3, x + 0.3, y + 0.3, LINE, MED, PAPER) + `<path d="M${F3(x - 0.17)} ${F3(y - 0.13)}h0.34M${F3(x - 0.17)} ${F3(y)}h0.34M${F3(x - 0.17)} ${F3(y + 0.13)}h0.34" stroke="${FINE}" stroke-width="0.045"/>`;
  if (kind === 'splitter') {
    // 四向分流器：十字形的底座（四边各一个口），中间一个方块
    const u = 0.38, v = 0.2;
    return poly([[x - v, y - u], [x + v, y - u], [x + v, y - v], [x + u, y - v], [x + u, y + v], [x + v, y + v], [x + v, y + u], [x - v, y + u], [x - v, y + v], [x - u, y + v], [x - u, y - v], [x - v, y - v]], LINE, MED, PAPER) + box(x - 0.1, y - 0.1, x + 0.1, y + 0.1, FINE, THIN);
  }
  return poly([[x, y - 0.36], [x + 0.36, y], [x, y + 0.36], [x - 0.36, y]], LINE, MED, PAPER) + `<circle cx="${F3(x)}" cy="${F3(y)}" r="0.085" fill="${FINE}"/>`;
}
