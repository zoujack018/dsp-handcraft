// 屏幕上的点和球面上的点互相换算，同 globe.js 着色器的算法。DIY 点选、拖动球上的小件用
import { cross, RAD, turn, unit } from '../../../../src/sphere/vec.js';

const FAR = 4.4;
/** 现在的镜头：参数同 globe.js 的 frame，w、h 是画布的 CSS 像素 */
export const lens = ({ yaw, pitch, zoom, margin, w, h }) => { const fy = margin * zoom * Math.sqrt(FAR * FAR - 1), m = Math.min(1, w / h); return { fx: (fy * m) / (w / h), fy: fy * m, cy: Math.cos(yaw), sy: Math.sin(yaw), cp: Math.cos(pitch), sp: Math.sin(pitch), w, h }; };
/** 屏幕上 (x, y) 点到半径 r（最外一层算 1）的球面上哪儿：单位向量，没点到回 null */
export function hit(L, x, y, r = 1) {
  const nx = ((x / L.w) * 2 - 1) / L.fx, ny = (1 - (y / L.h) * 2) / L.fy, a = nx * nx + ny * ny + 1, d = FAR * FAR - a * (FAR * FAR - r * r);
  if (d < 0) return null;
  const k = (FAR - Math.sqrt(d)) / a, X = nx * k, Y = ny * k, Z = k - FAR, t = Y * L.sp + Z * L.cp;
  return [(X * L.cy - t * L.sy) / r, (Y * L.cp - Z * L.sp) / r, (X * L.sy + t * L.cy) / r];
}
/** 正对着我们的那一点 */
export const front = (L) => hit(L, L.w / 2, L.h / 2);
/** 球面上一点落在屏幕哪儿，front 朝不朝着我们 */
export function show(L, p, r = 1) {
  const [x, y, z] = p.map((v) => v * r), t = z * L.cy - x * L.sy, X = x * L.cy + z * L.sy, Y = y * L.cp + t * L.sp, Z = t * L.cp - y * L.sp, w = Z + FAR;
  return { x: ((X * L.fx) / w + 1) * 0.5 * L.w, y: (1 - (Y * L.fy) / w) * 0.5 * L.h, front: -(X * X + Y * Y + Z * w) > 0 };
}
/** 图纸上的一点 → 现在朝哪。rot 是这一层的朝向，back 反着转的图纸先翻过来，spun 已经转过几弧度 */
export function outward(p, { rot, back, spun = 0 }) {
  const [x, y, z] = back ? [p[0], -p[1], -p[2]] : p, c = Math.cos(spun), s = Math.sin(spun);
  return turn(rot, [c * x - s * z, y, s * x + c * z]);
}
/** 反过来：现在朝着 p 的，在图纸上是哪一点 */
export function inward(p, { rot, back, spun = 0 }) {
  const [x, y, z] = turn([-rot[0], -rot[1], -rot[2], rot[3]], p), c = Math.cos(spun), s = Math.sin(spun), v = [c * x + s * z, y, -s * x + c * z];
  return back ? [v[0], -v[1], -v[2]] : v;
}
/** 绕着 mid 画一圈，离它 half 度：SVG 的 path，转到背面的那段不画 */
export function circle(L, mid, half, layer, r = 1) {
  const u = unit(cross(mid, Math.abs(mid[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), v = cross(mid, u), c = Math.cos(half * RAD), s = Math.sin(half * RAD);
  let out = '', on = false;
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * 2 * Math.PI, p = show(L, outward([0, 1, 2].map((k) => mid[k] * c + (u[k] * Math.cos(a) + v[k] * Math.sin(a)) * s), layer), r);
    if (p.front) out += `${on ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    on = p.front;
  }
  return out;
}
