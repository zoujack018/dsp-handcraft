// 裁图：玩家放的图在圆里（两张各盖半个球）、长框里（一张绕一圈）怎么摆，裁成后台要的几张小图。算位置的是纯函数
import { BLEED, beltHalf, disc, DOT, LONG, RADIUS, SIDE, TALL } from '../../../../src/sphere/lens.js';

/** 框的宽是高的几倍：圆是 1，绕一圈的长框是 2 */
const WIDE = { two: 1, round: 2 };
export const START = { x: 0.5, y: 0.5, zoom: 1 }, MOST = 5;
/** 透明底的标志可以缩小，四周露出底色，多长的一条都缩得进圆和长框里；别的图至少盖满框 */
export const least = (pic) => (pic.ground ? Math.min(0.4, (0.8 * Math.min(pic.w, pic.h)) / Math.hypot(pic.w, pic.h), (0.4 * pic.w) / pic.h) : 1);
/** 刚放进来怎么摆：照片盖满框，长条的标志先缩到两头都看得见，边上留一点 */
export const startOf = (pic, way) => { if (!pic?.ground) return START; const w = pic.w / WIDE[way], k = Math.min(w, pic.h) / Math.max(w, pic.h); return { ...START, zoom: k > 0.8 ? 1 : Math.max(least(pic), k * 0.8) }; };
/** 框在图上有多大：半高几个像素（zoom 1 是能放下的最大那个框） */
export const halfOf = (pic, cut, way) => Math.min(pic.w / WIDE[way], pic.h) / 2 / cut.zoom;
/** 挪过头、缩过头的拉回来：框不出图 */
export function fix(pic, cut, way) {
  const zoom = Math.max(least(pic), Math.min(MOST, cut.zoom)), h = halfOf(pic, { zoom }, way);
  const hold = (v, half, all) => { const e = Math.min(0.5, pic.ground ? 0 : half / all); return Math.max(e, Math.min(1 - e, v)); };
  return { zoom, x: hold(cut.x, h * WIDE[way], pic.w), y: hold(cut.y, h, pic.h) };
}
/** 手指在屏幕上拖了 dx、dy，框半高在屏幕上是 size：图跟着手走 */
export const drag = (pic, cut, way, dx, dy, size) => { const k = halfOf(pic, cut, way) / size; return fix(pic, { ...cut, x: cut.x - (dx * k) / pic.w, y: cut.y - (dy * k) / pic.h }, way); };
/** 滑杆 0～100 和放大几倍互换：一格一格是等比的 */
export const slideOf = (pic, zoom) => Math.round((100 * Math.log(zoom / least(pic))) / Math.log(MOST / least(pic)));
export const zoomOf = (pic, v) => least(pic) * (MOST / least(pic)) ** (v / 100);

const sheet = (w, h) => { const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; return [c, g]; };
/** 读一张图。大图先缩到 1000 以内；底是透明的衬一块底色：画的偏黑衬浅的，不然衬深的 */
export async function load(file) {
  const img = await createImageBitmap(file), k = Math.min(1, 1000 / Math.max(img.width, img.height)), [c, g] = sheet(Math.max(1, Math.round(img.width * k)), Math.max(1, Math.round(img.height * k)));
  g.drawImage(img, 0, 0, c.width, c.height); img.close();
  const ground = groundOf(g.getImageData(0, 0, c.width, c.height));
  if (ground === undefined) throw new Error('empty');
  return { canvas: c, w: c.width, h: c.height, ground, name: file.name };
}
/** 不透明的回 null，全空的回 undefined，透明底的回该衬什么颜色 */
export function groundOf({ width: w, height: h, data }) {
  let rim = 0, clear = 0, sum = 0, n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) { rim++; if (data[i + 3] < 40) clear++; }
    if (data[i + 3] > 127) { sum += data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11; n++; }
  }
  return !n ? undefined : clear <= rim / 2 ? null : sum / n < 90 ? [226, 231, 238] : [24, 26, 34];
}
/** 转 90 度 */
export function turned(pic) {
  const [c, g] = sheet(pic.h, pic.w);
  g.translate(pic.h, 0); g.rotate(Math.PI / 2); g.drawImage(pic.canvas, 0, 0);
  return { ...pic, canvas: c, w: pic.h, h: pic.w };
}
/** 把图画到 w×h 的画布上：框的中心在正中，框半高是 half 个像素。图不够大的地方接着画镜像，接缝那一截才有东西可用 */
export function lay(g, w, h, pic, cut, way, half, flip = false) {
  const k = half / halfOf(pic, cut, way), W = pic.w * k, H = pic.h * k;
  g.save(); g.fillStyle = pic.ground ? `rgb(${pic.ground})` : '#808080'; g.fillRect(0, 0, w, h);
  g.translate(w / 2, h / 2); if (flip) g.scale(-1, 1); g.translate(-cut.x * W, -cut.y * H);
  g.imageSmoothingQuality = 'high';
  for (const i of pic.ground ? [0] : [-1, 1, 0]) for (const j of pic.ground ? [0] : [-1, 1, 0]) { g.save(); g.translate((i + 0.5) * W, (j + 0.5) * H); g.scale(i ? -1 : 1, j ? -1 : 1); g.drawImage(pic.canvas, -W / 2 - 0.5, -H / 2 - 0.5, W + 1, H + 1); g.restore(); }
  g.restore();
}
/** 交给后台的一张：圆的是方图，圆外多带一截；长的左右各多带一截 */
export function cutOut(pic, cut, way, flip) {
  const [w, h, half] = way === 'two' ? [SIDE, SIDE, RADIUS] : [LONG, TALL, TALL / 2], [, g] = sheet(w, h);
  lay(g, w, h, pic, cut, way, half, flip);
  return { w, h, data: g.getImageData(0, 0, w, h).data };
}
/** 裁剪框里看到的：用得上的原样，框外淡淡的看得见是什么；圆边上怎么淡出照接缝来。belt 是有腰带的 */
export function sketch(canvas, pic, cut, way, { seam, belt, flip, ink }) {
  const g = canvas.getContext('2d'), { width: w, height: h } = canvas, half = halfIn(canvas, way);
  g.clearRect(0, 0, w, h); lay(g, w, h, pic, cut, way, half, flip);
  g.save(); g.globalCompositeOperation = 'destination-in';
  if (way === 'two') {
    const lo = disc(belt ? 90 - beltHalf(seam) : 90 - seam) * half, hi = Math.max(lo + 1, belt ? 0 : disc(90 + seam) * half), m = g.createRadialGradient(w / 2, h / 2, lo, w / 2, h / 2, hi);
    m.addColorStop(0, '#000'); m.addColorStop(1, 'rgb(0 0 0 / .16)'); g.fillStyle = m; g.fillRect(0, 0, w, h);
  } else {
    const m = g.createLinearGradient(0, 0, w, 0), at = (deg) => Math.max(0, Math.min(1, (w / 2 + (deg / 90) * half) / w));
    for (const [deg, a] of [[-180 - seam, 0.16], [-180 + seam, 1], [180 - seam, 1], [180 + seam, 0.16]]) m.addColorStop(at(deg), `rgb(0 0 0 / ${a})`);
    g.fillStyle = m; g.fillRect(0, 0, w, h);
  }
  g.restore(); g.strokeStyle = ink; g.lineWidth = Math.max(1, w / 240);
  g.beginPath(); if (way === 'two') g.arc(w / 2, h / 2, half, 0, 7); else g.rect(w / 2 - half * 2, h / 2 - half, half * 4, half * 2); g.stroke();
}
/** 裁剪框的画布上，框半高几个像素：四周留一圈看得见框外的图 */
export const halfIn = ({ width: w, height: h }, way) => (way === 'two' ? (h / 2) * 0.86 : Math.min((w / 4) * 0.9, (h / 2) * 0.9));
