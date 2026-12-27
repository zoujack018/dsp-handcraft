// 发电建筑和储物仓的线稿：能量枢纽、微型聚变发电站、射线接收站、太阳能板、火力发电厂、人造恒星、风力涡轮机、储物仓（小型、大型两种画法），以及没有专门画法的建筑。接口照 web/src/drawing.js 的 factoryShape(kind, cx, cy, w, h, o)。
import { PAPER, LINE, FINE, FAINT, HEAVY, MED, THIN, F3, seg, ring, rectD, box, poly, pol, spoke, glint } from './line-base.mjs';

export function factoryShape(kind0, cx, cy, w, h, o) {
  const { letter: mark, num, mini, text, tag, hidden, hatch, levels = 1 } = o;
  // 旧代码里储液罐借用熔炉、几种发电机共用 generator：这里拆开（sub 由调用的地方给，不给就按尺寸猜）
  const kind = kind0 === 'generator' ? (o.sub ?? (w < 3 ? 'wind' : Math.abs(w - h) < 0.5 ? 'star' : 'thermal')) : kind0 === 'smelter' && mark === '罐' ? 'tank' : kind0;
  const label = (x, y, size, room) => (mark ? tag(x, y, mark, num, F3(Math.min(size, room / 1.9))) : '');
  const x0 = cx - w / 2, y0 = cy - h / 2, x1 = cx + w / 2, y1 = cy + h / 2;
  const d = rectD(x0, y0, x1, y1);
  if (mini) return `<path d="${d}" fill="${PAPER}" stroke="${FINE}" stroke-width="0.22"/>`;
  if (hidden) return `<path d="${d}" fill="none" stroke="${FAINT}" stroke-width="${MED}" stroke-dasharray="0.3 0.18"/>`;
  let s = `<path d="${d}" fill="${PAPER}"/>` + `<path d="${d}" fill="none" stroke="${LINE}" stroke-width="${HEAVY}" stroke-linejoin="miter"/>`;

  if (kind === 'exchanger') {
    const p = 0.95, k = 0.3, c = 1.25, ch = 0.3;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const px = cx + sx * (w / 2 - k), py = cy + sy * (h / 2 - k);
      s += seg(px - sx * p, py - sy * p, cx + sx * (c - ch / 2), cy + sy * (c - ch / 2), FAINT, THIN) + box(Math.min(px, px - sx * p), Math.min(py, py - sy * p), Math.max(px, px - sx * p), Math.max(py, py - sy * p), FINE, MED, PAPER);
    }
    s += poly([[cx - c + ch, cy - c], [cx + c - ch, cy - c], [cx + c, cy - c + ch], [cx + c, cy + c - ch], [cx + c - ch, cy + c], [cx - c + ch, cy + c], [cx - c, cy + c - ch], [cx - c, cy - c + ch]], FINE, MED, PAPER);
    return s + label(cx, cy, 1.1, 2 * c - 0.3);
  }
  if (kind === 'fusion') {
    const r = Math.min(1.0, h * 0.33), px = x1 - 0.5 - r, bx1 = px - r - 0.3;
    s += box(x0 + 0.42, y0 + 0.45, bx1, y1 - 0.5, FAINT, THIN) + seg(bx1, cy - 0.1, px - r, cy - 0.1, FAINT, THIN) + seg(bx1, cy + 0.1, px - r, cy + 0.1, FAINT, THIN);
    s += ring(px, cy, r, FINE, MED, PAPER);
    for (let a = 0; a < 360; a += 60) s += spoke(px, cy, r * 0.46, r, a, FINE, 0.1);
    s += ring(px, cy, r * 0.46, FINE, THIN);
    return s + label((x0 + 0.42 + bx1) / 2, cy, 1.0, bx1 - x0 - 0.7);
  }
  if (kind === 'receiver') {
    // 射线接收站：伞面一样的锅盖，十二根伞骨，中间是馈源
    const r = w * 0.44, rh = 1.2;
    s += ring(cx, cy, r, FINE, MED, PAPER);
    for (let a = 15; a < 360; a += 30) s += spoke(cx, cy, rh, r, a, FINE, THIN);
    s += ring(cx, cy, rh, FINE, MED, PAPER);
    return s + label(cx, cy, 1.1, 2 * rh - 0.3);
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
    if (w > h * 1.5) {
      // 大型储物仓：箱体，两头是斜面（俯视是箱体里靠两端各一道折线），顶面留给「仓」字
      const k = 0.3, e = 0.5;
      s += box(x0 + k, y0 + k, x1 - k, y1 - k, FINE, MED);
      s += seg(x0 + k + e, y0 + k, x0 + k + e, y1 - k, FINE, THIN) + seg(x1 - k - e, y0 + k, x1 - k - e, y1 - k, FINE, THIN);
      for (const sx of [-1, 1]) s += seg(cx + sx * (w / 2 - k - e / 2), cy - 0.22, cx + sx * (w / 2 - k - e / 2), cy + 0.22, FAINT, 0.09);
      return s + (mark ? text(cx, cy, mark, 0.78, LINE, 500) : '');
    }
    // 小型储物仓：四个包角
    const k = 0.36, a = 0.36;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const px = cx + sx * (w / 2 - k), py = cy + sy * (h / 2 - k);
      s += `<path d="M${F3(px - sx * a)} ${F3(py)}H${F3(px)}V${F3(py - sy * a)}" fill="none" stroke="${FINE}" stroke-width="${MED}" stroke-linejoin="miter"/>`;
    }
    return s + (mark ? text(cx, cy, mark, 0.78, LINE, 500) : '');
  }
  return s + label(cx, cy, 1.0, w - 0.6);
}
