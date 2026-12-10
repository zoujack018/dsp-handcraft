// 线稿共用的颜色、三级线宽和画线小工具：line-power-store.mjs、line-v3.mjs 全用，line-v4.mjs 用其中一部分。
// 三级线：轮廓（占地，最粗）→ 特征线（一眼认出是什么机器）→ 细节线（放大才看）。
export const PAPER = '#112f52';
export const LINE = '#eef5ff';
export const FINE = '#a9c4e0';
export const FAINT = '#7394b8';
export const POWER = '#ffd666';
export const HEAVY = 0.085, MED = 0.055, THIN = 0.035;

export const F3 = (n) => +n.toFixed(3);
export const seg = (x1, y1, x2, y2, c, w, extra = '') => `<path d="M${F3(x1)} ${F3(y1)}L${F3(x2)} ${F3(y2)}" stroke="${c}" stroke-width="${w}" fill="none"${extra}/>`;
export const ring = (x, y, r, c, w, fill = 'none', extra = '') => `<circle cx="${F3(x)}" cy="${F3(y)}" r="${F3(r)}" fill="${fill}" stroke="${c}" stroke-width="${w}"${extra}/>`;
export const rectD = (x0, y0, x1, y1) => `M${F3(x0)} ${F3(y0)}H${F3(x1)}V${F3(y1)}H${F3(x0)}Z`;
export const box = (x0, y0, x1, y1, c, w, fill = 'none') => `<path d="${rectD(x0, y0, x1, y1)}" fill="${fill}" stroke="${c}" stroke-width="${w}" stroke-linejoin="miter"/>`;
export const poly = (pts, c, w, fill = 'none') => `<path d="M${pts.map(([x, y]) => `${F3(x)} ${F3(y)}`).join('L')}Z" fill="${fill}" stroke="${c}" stroke-width="${w}" stroke-linejoin="miter"/>`;
export const pol = (cx, cy, r, deg) => [cx + r * Math.cos(deg * Math.PI / 180), cy + r * Math.sin(deg * Math.PI / 180)];
/** 从圆心往外的一小段（r0 → r1），电极、夹具、刻度都用它 */
export const spoke = (cx, cy, r0, r1, deg, c, w) => seg(...pol(cx, cy, r0, deg), ...pol(cx, cy, r1, deg), c, w);
/** 玻璃球、恒星左上的一道高光弧 */
export const glint = (x, y, r) => `<path d="M${F3(x - r * 0.62)} ${F3(y - r * 0.25)}A${F3(r * 0.7)} ${F3(r * 0.7)} 0 0 1 ${F3(x - r * 0.15)} ${F3(y - r * 0.68)}" fill="none" stroke="${FINE}" stroke-width="${THIN}" stroke-linecap="round"/>`;
