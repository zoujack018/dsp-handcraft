// 球面上用的向量：y 是极轴，经纬度用度。经度照游戏的 Maths.Elerp：x = cos 经度，z = sin 经度
export const RAD = Math.PI / 180;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.sqrt(dot(a, a));
export const unit = (a) => { const l = len(a); return l > 1e-12 ? mul(a, 1 / l) : [0, 0, 0]; };
export const gap = (a, b) => len(sub(a, b));
export const angle = (a, b) => 2 * Math.asin(Math.min(1, gap(a, b) / 2));
/** 纬度、经度（度）→ 单位向量 */
export const at = (lat, lon) => { const a = lat * RAD, o = lon * RAD, c = Math.cos(a); return [Math.cos(o) * c, Math.sin(a), Math.sin(o) * c]; };
export const latOf = (p) => Math.asin(Math.max(-1, Math.min(1, p[1]))) / RAD;
export const lonOf = (p) => Math.atan2(p[2], p[0]) / RAD;
export function slerp(a, b, t) {
  const w = angle(a, b);
  if (w < 1e-9) return a;
  return unit(add(mul(a, Math.sin((1 - t) * w)), mul(b, Math.sin(t * w))));
}
const pole = (p) => Math.hypot(p[0], p[2]) < 1e-6;
/** 沿经纬线走的（经度、纬度各走各的，经度走近的一边） */
export function elerp(a, b, t) {
  const la = latOf(a), lb = latOf(b);
  let oa = lonOf(a), ob = lonOf(b);
  if (pole(a)) oa = ob;
  if (pole(b)) ob = oa;
  let d = (ob - oa) % 360;
  if (d < 0) d += 360;
  if (d > 180) d -= 360;
  return at(la + (lb - la) * t, oa + d * t);
}
/** 四元数 [x, y, z, w]：转一个向量、两个连着转、绕轴转多少度 */
export const turn = (q, v) => { const u = [q[0], q[1], q[2]], t = mul(cross(u, v), 2); return add(add(v, mul(t, q[3])), cross(u, t)); };
export const spin = (axis, deg) => { const u = unit(axis), s = Math.sin((deg * RAD) / 2); return [u[0] * s, u[1] * s, u[2] * s, Math.cos((deg * RAD) / 2)]; };
export const chain = (p, q) => [ // 先 q 后 p
  p[3] * q[0] + p[0] * q[3] + p[1] * q[2] - p[2] * q[1], p[3] * q[1] - p[0] * q[2] + p[1] * q[3] + p[2] * q[0],
  p[3] * q[2] + p[0] * q[1] - p[1] * q[0] + p[2] * q[3], p[3] * q[3] - p[0] * q[0] - p[1] * q[1] - p[2] * q[2]];
/** 把极轴转到这个方向的四元数 */
export function lift(to) {
  const b = unit(to), c = b[1];
  if (c < -1 + 1e-9) return [1, 0, 0, 0];
  const x = cross([0, 1, 0], b), q = [x[0], x[1], x[2], 1 + c], l = Math.hypot(...q);
  return q.map((v) => v / l);
}
