// 从蓝图的壳编号取纹样。缩样和球面共用同一组可平铺的线稿。
// w、h 是一个周期，span 是缩样上横向露出的范围。粗线在近看时更容易分辨。
const motifs = [
  { w: 90, h: 52, span: 192, d: 'M15 0H45L60 26H90 M60 26L45 52 M15 0L0 26L15 52' },
  { w: 48, h: 84, span: 128, odd: true, d: 'M-8 -14H8L16 -28H32L40 -14L32 0L40 14L32 28H16L8 14H-8L-16 0Z' },
  { w: 104, h: 60, span: 128, odd: true, d: 'M-15 -8.66L-4 -2.31M4 2.31L15 8.66 M-15 8.66L-4 2.31M4 -2.31L15 -8.66', thin: 'M-26 -15L26 15 M-26 15L26 -15', weight: 5 },
  { w: 80, h: 50, span: 130, odd: true, waves: true },
  { w: 154, h: 70, span: 182, d: 'M-16 0V17H0V53H-16V70 M0 35H44 M60 0V17H44V53H60V70 M60 0H138' },
  { w: 144, h: 84, span: 188, odd: true, d: 'M0 -13L11.25 -6.5V6.5L0 13L-11.25 6.5V-6.5Z M-72 12L-54 2L-36 12V32L-18 22L0 32L18 22L36 32V12L54 2L72 12' },
  { w: 104, h: 60, span: 162, d: 'M0 0L104 60V0L0 60Z M52 0V60 M0 30L52 0 M0 30L52 60 M52 0L104 30L52 60', fill: 'M26 15L52 0V30Z M78 45L104 30V60Z' },
];
export const COUNT = motifs.length;
export const repeats = motifs.map(({ w, h }) => [Math.round(3450 / w), 1725 / h]);

/** 用透明度存亮度。正面和背面、白纸和夜间的颜色交给着色器。 */
function trace(g, m, width, height, swatch) {
  const { w, h } = m, line = m.d && new Path2D(m.d), tint = m.fill && new Path2D(m.fill), thin = m.thin && new Path2D(m.thin);
  const step = m.odd ? h / 2 : h;
  g.lineJoin = 'round'; g.lineCap = 'butt';
  g.lineWidth = Math.max(m.weight ?? 2.6, swatch ? width / 34 : 0);
  for (let j = -2; j <= Math.ceil(height / step) + 2; j++) {
    for (let i = -1; i <= Math.ceil(width / w) + 1; i++) {
      g.save();
      g.translate((i + (m.odd && j % 2 ? 0.5 : 0)) * w, j * step);
      if (m.waves) {
        // 下一排的弧盖在上一排上面。
        g.beginPath(); g.arc(0, 0, 40, Math.PI, 2 * Math.PI);
        g.globalCompositeOperation = 'destination-out'; g.fill();
        g.globalCompositeOperation = 'source-over';
        for (const r of [40, 27, 14]) { g.beginPath(); g.arc(0, 0, r, Math.PI, Math.PI * 2); g.stroke(); }
      } else {
        if (tint) { g.globalAlpha = swatch ? 1 : 0.56; g.fill(tint); g.globalAlpha = 1; }
        if (thin) { g.globalAlpha = swatch ? 0.15 : 0.3; g.save(); g.lineWidth = 1.5; g.stroke(thin); g.restore(); g.globalAlpha = 1; }
        g.stroke(line);
      }
      g.restore();
    }
  }
}

export function sample(canvas, id, color) {
  const m = motifs[id], g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.save(); g.fillStyle = g.strokeStyle = color;
  const width = id === 2 ? 208 : m.span, height = id === 2 ? 136 : m.span;
  g.scale(canvas.width / width, canvas.height / height);
  trace(g, m, width, height, true);
  g.restore();
}

// 同一个 WebGL 纹理数组放七层。自动生成缩小后的各级纹理，转动到球的边缘时不会闪。
let tiles;
export function shellMaps(gl) {
  const n = 256, target = gl.TEXTURE_2D_ARRAY, texture = gl.createTexture();
  if (!tiles) {
    const g = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true });
    tiles = motifs.map((m) => {
      g.resetTransform(); g.clearRect(0, 0, n, n); g.scale(n / m.w, n / m.h);
      trace(g, m, m.w, m.h, false);
      const src = g.getImageData(0, 0, n, n).data, mask = new Uint8Array(n * n);
      for (let i = 0; i < mask.length; i++) mask[i] = src[4 * i + 3];
      return mask;
    });
  }
  gl.bindTexture(target, texture);
  gl.texStorage3D(target, 9, gl.R8, n, n, COUNT);
  tiles.forEach((mask, i) => gl.texSubImage3D(target, 0, 0, 0, i, n, n, 1, gl.RED, gl.UNSIGNED_BYTE, mask));
  gl.generateMipmap(target);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  return texture;
}
